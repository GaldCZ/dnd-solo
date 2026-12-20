/** Obrázek (GIF, WebP, PNG, JPG) místo videa poznáme podle přípony souboru. */
export function isImageUrl(url?: string): boolean {
  return !!url && /\.(gif|webp|png|jpe?g)(\?.*)?$/i.test(url);
}
