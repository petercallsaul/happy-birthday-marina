import * as THREE from "three";

interface Disposable {
  dispose: () => void;
}

export class ResourceTracker {
  private readonly disposables = new Set<Disposable>();

  track<T>(resource: T): T {
    if (
      resource !== null &&
      typeof resource === "object" &&
      "dispose" in resource &&
      typeof (resource as Disposable).dispose === "function"
    ) {
      this.disposables.add(resource as Disposable);
    }

    if (resource instanceof THREE.Object3D) {
      resource.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) {
          this.disposables.add(mesh.geometry);
        }
        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of materials) {
            this.disposables.add(mat);
            for (const value of Object.values(mat)) {
              if (value instanceof THREE.Texture) {
                this.disposables.add(value);
              }
            }
            const shaderMat = mat as THREE.ShaderMaterial;
            if (shaderMat.uniforms && typeof shaderMat.uniforms === "object") {
              for (const uniform of Object.values(shaderMat.uniforms)) {
                if (uniform?.value instanceof THREE.Texture) {
                  this.disposables.add(uniform.value);
                }
              }
            }
          }
        }
      });
    }

    return resource;
  }

  disposeAll(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.clear();
  }
}
