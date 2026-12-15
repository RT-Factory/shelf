// Frame flags in one place (AGENTS.md rule 1, business rules §5).
// Never add allow-same-origin, allow-top-navigation or allow-popups.
export const TILE_SANDBOX = 'allow-scripts allow-forms';
export const FRAME_SANDBOX = 'allow-scripts allow-forms allow-downloads';
/** Powers the browser asks the viewer about first (camera, microphone, location). Only on the artefact page and full screen. */
export const FRAME_ALLOW = 'camera *; microphone *; geolocation *; clipboard-write *; fullscreen *';
