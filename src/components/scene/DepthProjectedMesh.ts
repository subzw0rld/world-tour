import * as THREE from 'three';
import type { LoadedDepthSceneAsset } from '@/hooks/useAssetLoader';

export const DEPTH_PLANE_WIDTH = 200;
export const DEPTH_PLANE_HEIGHT = 112.5;
export const DEPTH_PLANE_SEGMENTS_X = 512;
export const DEPTH_PLANE_SEGMENTS_Y = 512;
export const DEFAULT_DISPLACEMENT_SCALE = 30;

export interface DepthProjectedMeshHandle {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  material: THREE.MeshBasicMaterial;
  setDisplacementScale: (scale: number) => void;
  dispose: () => void;
}

export interface CreateDepthProjectedMeshOptions {
  loadTexture?: (url: string) => THREE.Texture;
}

function defaultLoadTexture(url: string): THREE.Texture {
  const loader = new THREE.TextureLoader();
  return loader.load(url);
}

export function sanitizeDisplacementScale(scale: number | undefined): number {
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0) {
    return DEFAULT_DISPLACEMENT_SCALE;
  }
  return scale;
}

export function createDepthProjectedMaterial(
  colorTexture: THREE.Texture,
  depthTexture: THREE.Texture,
  displacementScale?: number,
): THREE.MeshBasicMaterial {
  const safeScale = sanitizeDisplacementScale(displacementScale);

  colorTexture.colorSpace = THREE.SRGBColorSpace;
  colorTexture.minFilter = THREE.LinearFilter;
  colorTexture.magFilter = THREE.LinearFilter;
  colorTexture.generateMipmaps = false;

  depthTexture.colorSpace = THREE.NoColorSpace;
  depthTexture.minFilter = THREE.LinearFilter;
  depthTexture.magFilter = THREE.LinearFilter;
  depthTexture.generateMipmaps = false;

  const uniforms = {
    uDepthMap: { value: depthTexture },
    uDisplacementScale: { value: safeScale },
  };

  const material = new THREE.MeshBasicMaterial({
    map: colorTexture,
    toneMapped: false,
  });

  material.userData = {
    ...material.userData,
    depthMap: depthTexture,
    displacementScale: safeScale,
    shaderUniforms: uniforms,
  };

  material.customProgramCacheKey = () => 'depth-projected-basic-v1';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDepthMap = uniforms.uDepthMap;
    shader.uniforms.uDisplacementScale = uniforms.uDisplacementScale;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uDepthMap;
uniform float uDisplacementScale;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float depthSample = texture2D(uDepthMap, uv).r;
transformed.z += depthSample * uDisplacementScale;`,
      );
  };

  return material;
}

export function createDepthProjectedCityMesh(
  asset: LoadedDepthSceneAsset,
  options: CreateDepthProjectedMeshOptions = {},
): DepthProjectedMeshHandle {
  const loadTexture = options.loadTexture ?? defaultLoadTexture;
  const colorTexture = loadTexture(asset.colorUrl);
  const depthTexture = loadTexture(asset.depthUrl);

  const geometry = new THREE.PlaneGeometry(
    DEPTH_PLANE_WIDTH,
    DEPTH_PLANE_HEIGHT,
    DEPTH_PLANE_SEGMENTS_X,
    DEPTH_PLANE_SEGMENTS_Y,
  );
  const material = createDepthProjectedMaterial(
    colorTexture,
    depthTexture,
    asset.displacementScale,
  );

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'DepthProjectedCityMesh';

  const setDisplacementScale = (nextScale: number) => {
    const safeScale = sanitizeDisplacementScale(nextScale);
    material.userData.displacementScale = safeScale;
    const shaderUniforms = material.userData.shaderUniforms as
      | { uDisplacementScale: { value: number } }
      | undefined;
    if (shaderUniforms) {
      shaderUniforms.uDisplacementScale.value = safeScale;
    }
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
    colorTexture.dispose();
    depthTexture.dispose();
  };

  return {
    mesh,
    material,
    setDisplacementScale,
    dispose,
  };
}
