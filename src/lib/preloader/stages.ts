export type PreloaderStageId =
  | 'metadata'
  | 'webgl'
  | 'geometry'
  | 'decompression'
  | 'calibration';

export interface PreloaderStageInfo {
  id: PreloaderStageId;
  label: string;
}

export const PRELOADER_STAGES: readonly PreloaderStageInfo[] = [
  { id: 'metadata', label: 'Fetching city metadata & landmark coordinates...' },
  { id: 'webgl', label: 'Initializing 3D WebGL engine...' },
  { id: 'geometry', label: 'Downloading 3D city geometry...' },
  { id: 'decompression', label: 'Decompressing meshes & textures...' },
  { id: 'calibration', label: 'Placing landmarks & calibrating drone camera...' },
] as const;

export const DEFAULT_TRIVIA: readonly string[] = [
  'Tip: Use the on-screen joystick or WASD / Arrow keys to fly smoothly around the city!',
  'Tip: Fly close to glowing landmarks and click them to uncover fun educational facts.',
];

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function getStageIndex(stage: PreloaderStageId): number {
  const index = PRELOADER_STAGES.findIndex((item) => item.id === stage);
  return index >= 0 ? index : 0;
}

export function getTriviaList(trivia?: readonly string[]): readonly string[] {
  if (!trivia || trivia.length === 0) {
    return DEFAULT_TRIVIA;
  }
  const cleaned = trivia.map((item) => item.trim()).filter((item) => item.length > 0);
  return cleaned.length > 0 ? cleaned : DEFAULT_TRIVIA;
}
