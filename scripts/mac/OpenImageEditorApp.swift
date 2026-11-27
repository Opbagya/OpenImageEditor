import Cocoa
import Darwin
import Foundation
import WebKit

final class StaticHttpServer {
  private var listenFd: Int32 = -1
  private let rootDir: URL
  private let queue = DispatchQueue(label: "openimageeditor.http", attributes: .concurrent)
  private(set) var port: UInt16 = 0
  private var running = false

  init(rootDir: URL) {
    self.rootDir = rootDir.standardizedFileURL
  }

  func start() throws -> UInt16 {
    listenFd = socket(AF_INET, SOCK_STREAM, 0)
    guard listenFd >= 0 else {
      throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
    }

    var yes: Int32 = 1
    setsockopt(listenFd, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))

    var addr = sockaddr_in()
    addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    addr.sin_family = sa_family_t(AF_INET)
    addr.sin_port = 0
    addr.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))

    let bindRes = withUnsafePointer(to: &addr) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        Darwin.bind(listenFd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
      }
    }
    guard bindRes == 0 else {
      let err = errno
      close(listenFd)
      throw NSError(domain: NSPOSIXErrorDomain, code: Int(err))
    }

    guard listen(listenFd, 64) == 0 else {
      let err = errno
      close(listenFd)
      throw NSError(domain: NSPOSIXErrorDomain, code: Int(err))
    }

    var boundAddr = sockaddr_in()
    var len = socklen_t(MemoryLayout<sockaddr_in>.size)
    _ = withUnsafeMutablePointer(to: &boundAddr) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        getsockname(listenFd, $0, &len)
      }
    }
    port = UInt16(bigEndian: boundAddr.sin_port)
    running = true

    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      self?.acceptLoop()
    }
    return port
  }

  func stop() {
    running = false
    if listenFd >= 0 {
      close(listenFd)
      listenFd = -1
    }
  }

  private func acceptLoop() {
    while running && listenFd >= 0 {
      var clientAddr = sockaddr_in()
      var clientLen = socklen_t(MemoryLayout<sockaddr_in>.size)
      let clientFd = withUnsafeMutablePointer(to: &clientAddr) {
        $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
          accept(listenFd, $0, &clientLen)
        }
      }
      if clientFd < 0 {
        if errno == EINTR { continue }
        break
      }
      queue.async { [weak self] in
        self?.handleClient(fd: clientFd)
      }
    }
  }

  private func handleClient(fd: Int32) {
    defer { close(fd) }
    var buffer = [UInt8](repeating: 0, count: 8192)
    let bytesRead = read(fd, &buffer, buffer.count)
    guard bytesRead > 0,
          let request = String(bytes: buffer[0..<bytesRead], encoding: .utf8),
          let firstLine = request.split(separator: "\r\n", maxSplits: 1).first else {
      return
    }

    let parts = firstLine.split(separator: " ")
    guard parts.count >= 2 else { return }
    let rawTarget = String(parts[1])
    let cleanPath = rawTarget.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"

    if cleanPath.hasPrefix("/api/") {
      let json = Data("{\"available\":false}".utf8)
      sendResponse(fd: fd, status: "404 Not Found", contentType: "application/json; charset=utf-8", body: json)
      return
    }

    var rel = cleanPath == "/" ? "index.html" : String(cleanPath.drop(while: { $0 == "/" }))
    if rel.isEmpty { rel = "index.html" }

    var candidate = rootDir.appendingPathComponent(rel).standardizedFileURL
    if !candidate.path.hasPrefix(rootDir.path) || !FileManager.default.fileExists(atPath: candidate.path) {
      candidate = rootDir.appendingPathComponent("index.html")
    } else {
      var isDir: ObjCBool = false
      if FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDir), isDir.boolValue {
        candidate = candidate.appendingPathComponent("index.html")
      }
    }

    guard let data = try? Data(contentsOf: candidate) else {
      let missing = Data("Not Found".utf8)
      sendResponse(fd: fd, status: "404 Not Found", contentType: "text/plain; charset=utf-8", body: missing)
      return
    }

    sendResponse(fd: fd, status: "200 OK", contentType: mimeType(for: candidate.pathExtension), body: data)
  }

  private func sendResponse(fd: Int32, status: String, contentType: String, body: Data) {
    let headers = "HTTP/1.1 \(status)\r\nContent-Type: \(contentType)\r\nContent-Length: \(body.count)\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
    var payload = Data(headers.utf8)
    payload.append(body)
    payload.withUnsafeBytes { rawBuf in
      guard let base = rawBuf.baseAddress else { return }
      var sent = 0
      while sent < payload.count {
        let n = Darwin.write(fd, base.advanced(by: sent), payload.count - sent)
        if n <= 0 { break }
        sent += n
      }
    }
  }

  private func mimeType(for ext: String) -> String {
    switch ext.lowercased() {
    case "html": return "text/html; charset=utf-8"
    case "js", "mjs": return "application/javascript; charset=utf-8"
    case "css": return "text/css; charset=utf-8"
    case "json": return "application/json; charset=utf-8"
    case "svg": return "image/svg+xml"
    case "png": return "image/png"
    case "jpg", "jpeg": return "image/jpeg"
    case "webp": return "image/webp"
    case "webmanifest": return "application/manifest+json; charset=utf-8"
    case "woff2": return "font/woff2"
    default: return "application/octet-stream"
    }
  }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {
  private var window: NSWindow!
  private var webView: WKWebView!
  private var staticServer: StaticHttpServer?
  private var nodeProcess: Process?

  func applicationDidFinishLaunching(_ notification: Notification) {
    buildMenuBar()

    let config = WKWebViewConfiguration()
    config.userContentController.add(self, name: "oieSaveFile")

    window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
      styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered,
      defer: false
    )
    window.title = "OpenImageEditor"
    window.appearance = NSAppearance(named: .darkAqua)
    window.backgroundColor = NSColor(calibratedRed: 0.075, green: 0.075, blue: 0.078, alpha: 1.0)
    window.center()

    webView = WKWebView(frame: window.contentView!.bounds, configuration: config)
    webView.autoresizingMask = [.width, .height]
    webView.uiDelegate = self
    webView.navigationDelegate = self
    webView.setValue(false, forKey: "drawsBackground")

    window.contentView?.addSubview(webView)
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)

    launchStudioBackend { [weak self] url in
      DispatchQueue.main.async {
        self?.webView.load(URLRequest(url: url))
      }
    }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
    true
  }

  func applicationWillTerminate(_ notification: Notification) {
    staticServer?.stop()
    if let proc = nodeProcess, proc.isRunning {
      proc.terminate()
    }
  }

  private func launchStudioBackend(completion: @escaping (URL) -> Void) {
    guard let resourcePath = Bundle.main.resourcePath else { return }
    let studioRoot = URL(fileURLWithPath: resourcePath).appendingPathComponent("studio")
    let distDir = studioRoot.appendingPathComponent("dist")
    let cliPath = studioRoot.appendingPathComponent("bin/openimageeditor.mjs")

    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      if let nodePath = self?.findNodeExecutable(), FileManager.default.fileExists(atPath: cliPath.path) {
        let projectDir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Pictures/OpenImageEditor")
        try? FileManager.default.createDirectory(at: projectDir, withIntermediateDirectories: true)

        if let url = self?.startNodeServer(nodePath: nodePath, cliPath: cliPath.path, projectDir: projectDir.path) {
          completion(url)
          return
        }
      }

      let server = StaticHttpServer(rootDir: distDir)
      if let port = try? server.start(), let url = URL(string: "http://127.0.0.1:\(port)/") {
        self?.staticServer = server
        completion(url)
      }
    }
  }

  private func findNodeExecutable() -> String? {
    let candidates = ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"]
    for path in candidates where FileManager.default.isExecutableFile(atPath: path) {
      return path
    }
    let probe = Process()
    let out = Pipe()
    probe.executableURL = URL(fileURLWithPath: "/bin/zsh")
    probe.arguments = ["-lc", "command -v node"]
    probe.standardOutput = out
    probe.standardError = FileHandle.nullDevice
    if (try? probe.run()) != nil {
      probe.waitUntilExit()
      let found = String(data: out.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)?
        .trimmingCharacters(in: .whitespacesAndNewlines)
      if let found, !found.isEmpty, FileManager.default.isExecutableFile(atPath: found) {
        return found
      }
    }
    return nil
  }

  private func startNodeServer(nodePath: String, cliPath: String, projectDir: String) -> URL? {
    let proc = Process()
    let outPipe = Pipe()
    proc.executableURL = URL(fileURLWithPath: nodePath)
    proc.arguments = [cliPath, "open", projectDir, "--no-browser"]
    proc.standardOutput = outPipe
    proc.standardError = FileHandle.nullDevice

    do {
      try proc.run()
    } catch {
      return nil
    }
    nodeProcess = proc

    let sema = DispatchSemaphore(value: 0)
    var discoveredUrl: URL?
    var acc = ""

    outPipe.fileHandleForReading.readabilityHandler = { handle in
      let chunk = handle.availableData
      if chunk.isEmpty {
        handle.readabilityHandler = nil
        sema.signal()
        return
      }
      if discoveredUrl != nil { return }
      if let text = String(data: chunk, encoding: .utf8) {
        acc += text
        if let range = acc.range(of: "http://127\\.0\\.0\\.1:[0-9]+", options: .regularExpression) {
          discoveredUrl = URL(string: String(acc[range]))
          sema.signal()
        }
      }
    }

    _ = sema.wait(timeout: .now() + 3.0)
    if discoveredUrl == nil, proc.isRunning {
      outPipe.fileHandleForReading.readabilityHandler = nil
      proc.terminate()
      nodeProcess = nil
    }
    return discoveredUrl
  }

  // MARK: - WKUIDelegate (Open files, Prompts, External Links)

  func webView(
    _ webView: WKWebView,
    runOpenPanelWith parameters: WKOpenPanelParameters,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping ([URL]?) -> Void
  ) {
    let panel = NSOpenPanel()
    panel.canChooseFiles = true
    panel.canChooseDirectories = false
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.beginSheetModal(for: window) { response in
      completionHandler(response == .OK ? panel.urls : nil)
    }
  }

  func webView(
    _ webView: WKWebView,
    runJavaScriptAlertPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping () -> Void
  ) {
    let alert = NSAlert()
    alert.messageText = "OpenImageEditor"
    alert.informativeText = message
    alert.addButton(withTitle: "OK")
    alert.beginSheetModal(for: window) { _ in completionHandler() }
  }

  func webView(
    _ webView: WKWebView,
    runJavaScriptConfirmPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping (Bool) -> Void
  ) {
    let alert = NSAlert()
    alert.messageText = "OpenImageEditor"
    alert.informativeText = message
    alert.addButton(withTitle: "OK")
    alert.addButton(withTitle: "Cancel")
    alert.beginSheetModal(for: window) { response in
      completionHandler(response == .alertFirstButtonReturn)
    }
  }

  func webView(
    _ webView: WKWebView,
    runJavaScriptTextInputPanelWithPrompt prompt: String,
    defaultText: String?,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping (String?) -> Void
  ) {
    let alert = NSAlert()
    alert.messageText = prompt
    alert.addButton(withTitle: "OK")
    alert.addButton(withTitle: "Cancel")
    let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24))
    input.stringValue = defaultText ?? ""
    alert.accessoryView = input
    alert.beginSheetModal(for: window) { response in
      completionHandler(response == .alertFirstButtonReturn ? input.stringValue : nil)
    }
  }

  func webView(
    _ webView: WKWebView,
    createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = navigationAction.request.url {
      NSWorkspace.shared.open(url)
    }
    return nil
  }

  // MARK: - WKScriptMessageHandler (Native Export Save Sheet)

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.name == "oieSaveFile",
          let body = message.body as? [String: Any],
          let filename = body["filename"] as? String,
          let base64 = body["base64"] as? String,
          let data = Data(base64Encoded: base64) else {
      return
    }
    let panel = NSSavePanel()
    panel.nameFieldStringValue = filename
    panel.beginSheetModal(for: window) { response in
      guard response == .OK, let dest = panel.url else { return }
      try? data.write(to: dest)
    }
  }

  private func buildMenuBar() {
    let mainMenu = NSMenu()

    let appMenuItem = NSMenuItem()
    mainMenu.addItem(appMenuItem)
    let appMenu = NSMenu()
    appMenu.addItem(withTitle: "About OpenImageEditor", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
    appMenu.addItem(NSMenuItem.separator())
    appMenu.addItem(withTitle: "Quit OpenImageEditor", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    appMenuItem.submenu = appMenu

    let editMenuItem = NSMenuItem()
    mainMenu.addItem(editMenuItem)
    let editMenu = NSMenu(title: "Edit")
    editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
    editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
    editMenu.addItem(NSMenuItem.separator())
    editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
    editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    editMenuItem.submenu = editMenu

    NSApp.mainMenu = mainMenu
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
