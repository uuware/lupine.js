// three.js on native has no <img> for its TextureLoader. Everything else works as it is:
//   <GL onContext={(gl) => { const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl }); ... }} />
import { loadImage } from './canvas';

/** A texture of a picture: http(s), data:, asset:/ (an imported file) or a path. */
export const loadTexture = async (THREE: any, src: string): Promise<any> => {
  const texture = new THREE.Texture(await loadImage(src));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};
