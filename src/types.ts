export type ToolMode =
  | 'select'
  | 'pencil'
  | 'circle'
  | 'rect'
  | 'lasso'
  | 'text'
  | 'crop';

export interface Point {
  x: number; // normalized 0..1 relative to canvas
  y: number;
}

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AttachmentItem {
  id: string;
  tag: string; // @image1, @image2, ...
  name: string;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  opacity: number;
  mode: 'overlay' | 'reference';
  instruction: string;
}

export interface EditRegion {
  id: string;
  tool: 'pencil' | 'circle' | 'rect' | 'lasso';
  label: string;
  points: Point[];
  bbox: BBox;
  instruction: string;
}

export interface DetectedObject {
  id: string;
  label: string;
  bbox: BBox;
  contour?: Array<{ x: number; y: number }>;
}

export interface TextLayer {
  id: string;
  text: string;
  x: number; // normalized 0..1
  y: number;
  fontSize: number; // relative px at 1024w
  color: string;
  fontFamily: string;
  bgColor: string;
  curve?: number; // -100..100 (0 = straight)
  rotation?: number; // -180..180 degrees
}

export interface SvgOverlayLayer {
  id: string;
  label: string;
  svg: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface QueuedEdit {
  id: string;
  targetId: string;
  targetTag: string; // e.g., "@image1", "Sunglasses", "Circled #1"
  kind: 'region' | 'attachment' | 'text-edit' | 'prompt';
  instruction: string;
}

export interface HistoryVersion {
  id: string;
  label: string;
  provider: string;
  dataUrl: string;
  createdAt: number;
}

export interface Adjustments {
  brightness: number; // 100 default
  contrast: number; // 100 default
  saturate: number; // 100 default
  warmth: number; // 0 default (-50..50)
  blur: number; // 0..12
  grayscale: number; // 0..100
  sepia: number; // 0..100
}

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
  preset: string;
}

export interface ProjectState {
  id: string;
  name: string;
  updatedAt: number;
  canvasWidth: number;
  canvasHeight: number;
  baseImageDataUrl: string | null;
  attachments: AttachmentItem[];
  regions: EditRegion[];
  textLayers: TextLayer[];
  svgOverlays: SvgOverlayLayer[];
  queue: QueuedEdit[];
  history: HistoryVersion[];
  historyIndex: number;
  adjustments: Adjustments;
}

export interface ProviderInfo {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  description: string;
  keyUrl: string;
  keyLabel: string;
  docsUrl: string;
  envVars: string[];
  defaultModel: string;
  models: string[];
  defaultBaseUrl?: string;
  keyless?: boolean;
  capabilities: string[];
  configured: boolean;
  source: 'env' | 'vault' | 'local' | 'browser' | 'locked' | 'none' | 'invalid';
  envName: string | null;
  last4: string | null;
  selectedModel: string;
  baseUrl: string;
}

export type CustomApiFormat =
  | 'openai-responses'
  | 'openai-images'
  | 'openai-chat'
  | 'anthropic-messages'
  | 'google-gemini';

export interface CustomKeyConfig {
  enabled: boolean;
  name: string;
  format: CustomApiFormat;
  address: string;
  model: string;
  configured: boolean;
  last4: string | null;
}

export interface ProvidersState {
  activeProvider: string;
  vaultLocked: boolean;
  passphraseProtected: boolean;
  vaultPath: string;
  filePermissions: string | null;
  providers: ProviderInfo[];
  customKey: CustomKeyConfig;
}

export interface AgentInfo {
  id: string;
  name: string;
  docsUrl: string;
  keyUrl?: string;
  installed?: boolean;
  command: string;
  prompt: string;
}

export interface AgentBridgeInfo {
  projectDir: string;
  skillPath: string;
  serverUrl: string;
  lanUrls: string[];
  lanPin: string | null;
  agents: AgentInfo[];
}

export type ExportFormat = 'png' | 'jpeg' | 'webp' | 'avif' | 'bmp' | 'ico' | 'tiff' | 'svg';
export type ExportScale = '1x' | '2k' | '4k';
