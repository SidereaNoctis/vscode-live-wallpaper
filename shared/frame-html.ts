const frameStyle =
  "html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:var(--vscode-editor-background,#171d21)}#wall{position:absolute;inset:0;overflow:hidden;pointer-events:none}#wall canvas{display:block}";
export function frameHtml(script: string, csp: string, nonce: string) {
  return (
    '<!doctype html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-' +
    nonce +
    "'; style-src 'unsafe-inline'; img-src " +
    csp +
    " data: blob:; media-src " +
    csp +
    " blob:; connect-src " +
    csp +
    ' blob:; worker-src blob:"><style>' +
    frameStyle +
    '</style></head><body><div id="wall"></div><script nonce="' +
    nonce +
    '" src="' +
    script +
    '"></script></body></html>'
  );
}
