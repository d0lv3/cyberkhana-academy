/* ─── How wide the words are ───
 * Labels sit in boxes the drawing has to size itself. Counting characters came
 * out wrong for Arabic, and for anything with many wide or narrow letters. */

import type React from 'react';
import { useEffect, useState } from 'react';

export const MONO = "'JetBrains Mono', 'Fira Code', 'Cascadia Code', 'Consolas', monospace";
export const SANS = "'Poppins', sans-serif";
const ARABIC = "'IBM Plex Sans Arabic', 'Poppins', sans-serif";

export const isArabic = (text: string) => /[\u0600-\u06FF]/.test(text);

/** The face a label is set in: neither of the Latin ones has Arabic letters. */
export const fontFor = (text: string, latin: string) => (isArabic(text) ? ARABIC : latin);

/** Reading direction for a label centred on a point. The diagram itself is laid
 *  out left to right, which would put "خادم DNS" back to front. */
export const directionFor = (text: string): React.CSSProperties => ({
  direction: isArabic(text) ? 'rtl' : 'ltr',
});

let ctx: CanvasRenderingContext2D | null | undefined;
const cache = new Map<string, number>();

export function textWidth(text: string, size: number, weight: number, latin: string): number {
  if (!text) return 0;
  const family = fontFor(text, latin);
  const key = `${weight}|${family}|${text}`;
  let at100 = cache.get(key);
  if (at100 === undefined) {
    if (ctx === undefined) ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.font = `${weight} 100px ${family}`;
      at100 = ctx.measureText(text).width;
    } else {
      at100 = text.length * 60;
    }
    cache.set(key, at100);
  }
  return (at100 * size) / 100;
}

/** Changes once the web fonts are in, so widths taken before that are redone. */
export function useFontsVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    const redo = () => {
      if (!current) return;
      cache.clear();
      setVersion((v) => v + 1);
    };
    void document.fonts?.ready.then(redo);
    document.fonts?.addEventListener?.('loadingdone', redo);
    return () => {
      current = false;
      document.fonts?.removeEventListener?.('loadingdone', redo);
    };
  }, []);
  return version;
}
