/// <reference types="vite/client" />

declare module 'utif' {
  const UTIF: {
    decode: (buf: ArrayBuffer) => Array<{ width: number; height: number }>;
    decodeImage: (buf: ArrayBuffer, ifd: { width: number; height: number }) => void;
    toRGBA8: (ifd: { width: number; height: number }) => Uint8Array;
    encodeImage: (rgba: Uint8Array, w: number, h: number) => ArrayBuffer;
  };
  export default UTIF;
}
