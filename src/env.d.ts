/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

// lib.dom にまだない Speculation Rules (prerender) の状態。非対応ブラウザでは undefined。
interface Document {
  readonly prerendering?: boolean;
}
