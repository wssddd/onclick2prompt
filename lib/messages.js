// Message action constants. Using these instead of raw strings lets
// IDEs rename/refactor, and makes the wire protocol discoverable.

export const ACT = Object.freeze({
  // content -> sw
  SEND: "send",
  SAVE: "save",
  SEND_PROMPT: "sendPrompt",
  OPEN_LIBRARY: "openLibrary",
  // Apple Notes bridge — fired from the library UI (Phase 4)
  SEND_NOTE: "sendNote",
  // sw/popup -> content
  REQUEST_SELECTION: "requestSelection",
  TOAST: "toast",
  CAPTURE_THUMB: "captureThumb",
});
