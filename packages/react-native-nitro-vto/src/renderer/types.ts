// What every tracking backend hands the renderer.

// Face mesh topology, constant for a backend (ARKit: 1220 vertices; ARCore and
// MediaPipe: 468, MediaPipe's canonical topology).
export interface FaceTopology {
  vertexCount: number;
  triangles: Uint16Array | Uint32Array | number[];
  // Two mesh vertices whose midpoint (Y/Z) is the nose bridge (ADR 0004).
  bridgeVertices: [number, number];
}

export interface FacePose {
  // Face-local -> camera, column-major 4x4, metres (three.js camera
  // convention: x right, y up, -z forward).
  matrix: Float32Array;
  // Mesh vertices in face-local space, metres (x, y, z per vertex).
  vertices: Float32Array;
}
