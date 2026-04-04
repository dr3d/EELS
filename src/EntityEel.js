import * as THREE from 'three';

export class EntityEel {
    constructor(scene, startX, startZ, eelColor, sizeScale = 1.0) {
        this.scene      = scene;
        this.sizeScale  = sizeScale;
        // Babies are shorter with fewer bones; adults long and languid
        this.numBones   = Math.round(64 * sizeScale);
        this.eelLength  = 6.0 * sizeScale;
        this.speed      = 0.32 / sizeScale; // small ones move relatively faster
        this.timeOffset = Math.random() * 1000;

        // Navigation
        this.headPos = new THREE.Vector3(startX, 0, startZ);
        this.headDir = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
        this.target  = new THREE.Vector3();

        // Predation state
        this.huntMode     = false;
        this.huntCooldown = 0;
        this.huntX = this.huntZ = 0;

        // How long this eel will pursue its current idea before reconsidering
        this.thinkTimer = 0;

        // Per-eel wave DNA — randomised so no two eels move alike
        this.wave = {
            postureSpeed : 0.3  + Math.random() * 0.5,  // how fast the big S rolls through
            postureStep  : 0.10 + Math.random() * 0.10, // wavelength of the big body bend
            postureAmp   : 0.16 + Math.random() * 0.16, // how deep the whole-body curve goes
            propSpeed    : 1.6  + Math.random() * 1.4,  // propulsive ripple rate
            propStep     : 0.36 + Math.random() * 0.22, // propulsive wavelength
            propAmp      : 0.08 + Math.random() * 0.14, // tail-drive strength
            dorsalMix    : 0.04 + Math.random() * 0.10, // vertical nod amount
        };

        this._buildMesh(eelColor);
        this.pickNewTarget();
    }

    _createSkinTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        const ctx = canvas.getContext('2d');
        const img = ctx.createImageData(256, 256);
        const d   = img.data;

        for (let x = 0; x < 256; x++) {
            for (let y = 0; y < 256; y++) {
                const i = (x + y * 256) * 4;
                // Multi-frequency sine interference — organic mottling
                const n1 = Math.sin(x * 0.09 + y * 0.06) * Math.cos(x * 0.04 - y * 0.10);
                const n2 = Math.sin(x * 0.17 - y * 0.13) * Math.cos(x * 0.06 + y * 0.05);
                const n3 = Math.sin(x * 0.04 + y * 0.22) * 0.4;
                const n  = (n1 + n2 + n3) / 2.4; // -1 to 1

                // Almost black, just enough green to read as mottled in reflected light
                const b   = 0.18 + n * 0.14;  // 0.04 → 0.32 — very dark range
                d[i]   = Math.floor(4  * b);   // R — trace only
                d[i+1] = Math.floor(28 * b);   // G — dim green dominant
                d[i+2] = Math.floor(7  * b);   // B — minimal
                d[i+3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(3, 1); // 3 repeats around girth, 1 along length
        return tex;
    }

    _buildMesh(eelColor) {
        const L = this.eelLength;
        const N = this.numBones;
        const boneSpacing = L / (N - 1);
        const HEAD_R = 0.13 * this.sizeScale;
        const TAIL_R = 0.018 * this.sizeScale;

        // ── Geometry ───────────────────────────────────────────────────────────
        // openEnded: true — no flat caps; head gets a hemisphere child on bone[0]
        const geo = new THREE.CylinderGeometry(TAIL_R, HEAD_R, L, 10, N * 2, true);
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, 0, -L / 2);
        // head at z=0 (mesh origin, faces +Z = forward), tail at z=-L (trails behind)

        // ── Skin weights ───────────────────────────────────────────────────────
        const pos    = geo.attributes.position;
        const skinIdx = new Uint16Array(pos.count * 4);
        const skinWgt = new Float32Array(pos.count * 4);

        for (let vi = 0; vi < pos.count; vi++) {
            const t  = Math.max(0, Math.min(1, -pos.getZ(vi) / L)); // 0=head, 1=tail
            const fi = t * (N - 1);
            const b0 = Math.floor(fi);
            const b1 = Math.min(b0 + 1, N - 1);
            const w1 = fi - b0;

            skinIdx[vi * 4] = b0;  skinIdx[vi * 4 + 1] = b1;
            skinWgt[vi * 4] = 1 - w1;  skinWgt[vi * 4 + 1] = w1;
        }

        geo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute(skinIdx, 4));
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWgt, 4));

        // ── Material — slimy wet skin ─────────────────────────────────────────
        // MeshPhysicalMaterial clearcoat simulates the transparent slime layer:
        // low clearcoatRoughness = mirror-like glisten under point lights
        const mat = new THREE.MeshPhysicalMaterial({
            map:                this._createSkinTexture(),
            roughness:          0.45,   // body surface under the slime coat
            metalness:          0.0,
            clearcoat:          1.0,    // full wet slime coat
            clearcoatRoughness: 0.02,   // near-mirror — light rolls off like wet skin
            emissive:           new THREE.Color(0x010802),
            emissiveIntensity:  0.35,   // barely glowing — let the clearcoat do the work
        });

        // ── Bone chain ────────────────────────────────────────────────────────
        this.bones = [];
        for (let i = 0; i < N; i++) {
            const bone = new THREE.Bone();
            if (i > 0) {
                this.bones[i - 1].add(bone);
                bone.position.set(0, 0, -boneSpacing);
            }
            this.bones.push(bone);
        }

        // ── SkinnedMesh ───────────────────────────────────────────────────────
        this.mesh = new THREE.SkinnedMesh(geo, mat);
        this.mesh.add(this.bones[0]);
        this.mesh.bind(new THREE.Skeleton(this.bones));
        this.mesh.position.copy(this.headPos);

        // ── Head cap — hemisphere child of bone[0] ───────────────────────────
        // Sits at z=0 in bone[0]'s local space (the head tip, facing +Z forward).
        // SphereGeometry hemisphere: rounded part at +Y → rotateX(-PI/2) → rounded at +Z ✓
        const capGeo = new THREE.SphereGeometry(HEAD_R, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        capGeo.rotateX(Math.PI / 2); // +Y (dome) → +Z (forward out of face)
        const capMesh = new THREE.Mesh(capGeo, mat);
        // Stretch 2.5x along local Z = elongated eel snout, oval not round
        capMesh.scale.set(1, 1, 2.5);
        this.bones[0].add(capMesh);

        this.scene.add(this.mesh);
    }

    // ── Navigation ─────────────────────────────────────────────────────────────

    pickNewTarget() {
        if (this.huntMode) {
            this.target.set(
                this.huntX + (Math.random() - 0.5) * 2,
                this.target.y,
                this.huntZ + (Math.random() - 0.5) * 2
            );
            this.thinkTimer = 3 + Math.random() * 3; // re-zero in on prey every few seconds
        } else {
            const angle = Math.random() * Math.PI * 2;
            const dist  = 10 + Math.random() * 10;
            this.target.set(
                this.headPos.x + Math.cos(angle) * dist,
                this.headPos.y,
                this.headPos.z + Math.sin(angle) * dist
            );
            // Adults hold an idea for 3-6s; babies are more restless
            this.thinkTimer = (3 + Math.random() * 3) * this.sizeScale;
        }
    }

    setHuntTarget(x, z) {
        this.huntMode     = true;
        this.huntX        = x;
        this.huntZ        = z;
        this.huntCooldown = 10.0;
        this.speed        = 1.1;
        this.pickNewTarget();
    }

    // Exposed for MapGenerator — replaces old eel.segments[0].position
    getHeadPosition() { return this.headPos; }

    // ── Per-frame update ────────────────────────────────────────────────────────

    update(time, delta) {
        // Hunt cooldown
        if (this.huntMode) {
            this.huntCooldown -= delta;
            if (this.huntCooldown <= 0) { this.huntMode = false; this.speed = 2.0; }
        }

        // Smooth steering toward target (horizontal only — Y is handled by floor snap)
        const toTarget = new THREE.Vector3()
            .subVectors(this.target, this.headPos)
            .setY(0);

        if (toTarget.lengthSq() > 0.01) {
            // High rate + low speed = tight turning radius (~3-4x body width)
            this.headDir.lerp(toTarget.normalize(), 5.0 * delta).normalize();
        }
        // New idea when timer expires OR when close enough — whichever comes first
        this.thinkTimer -= delta;
        if (this.thinkTimer <= 0 || this.headPos.distanceTo(this.target) < 2.0) {
            this.pickNewTarget();
        }

        // Advance
        const spd = this.speed + Math.sin(time * 2 + this.timeOffset) * 0.15;
        this.headPos.addScaledVector(this.headDir, spd * delta);

        // Sync mesh position and orientation
        this.mesh.position.copy(this.headPos);
        this.mesh.lookAt(this.headPos.clone().add(this.headDir));

        // ── Bone wave animation ───────────────────────────────────────────────
        // Traveling sine wave from head to tail.
        // - Amplitude grows quadratically (tail does the work, head barely moves)
        // - Phase offset per bone makes wave travel head→tail
        // - Secondary vertical wave at lower frequency adds 3D undulation
        // ── Two-frequency wave system (per-eel randomised DNA) ───────────────
        const w       = this.wave;
        const hunt    = this.huntMode;
        const scale   = this.sizeScale;
        const offset  = this.timeOffset * 0.001;

        // Hunting speeds up both waves
        const postureSpeed = (hunt ? w.postureSpeed * 2.0 : w.postureSpeed) / scale;
        const propSpeed    = (hunt ? w.propSpeed    * 1.8 : w.propSpeed)    / scale;

        this.bones.forEach((bone, i) => {
            const t = i / (this.numBones - 1); // 0 = head, 1 = tail

            // Posture wave — whole-body bend, unique character per eel
            const postureAmp   = w.postureAmp + t * 0.12;
            const posturePhase = time * postureSpeed - i * w.postureStep + offset;
            const posture      = Math.sin(posturePhase) * postureAmp;

            // Propulsive wave — muscular ripple, grows toward tail
            const propAmp   = 0.01 + t * t * w.propAmp;
            const propPhase = time * propSpeed - i * w.propStep + offset;
            const prop      = Math.sin(propPhase) * propAmp;

            bone.rotation.y = posture + prop;

            // Vertical nod — each eel has its own dorsal personality
            bone.rotation.x = Math.sin(posturePhase * 0.5 + 1.4) * (w.dorsalMix + t * 0.06);
        });
    }

    destroy() {
        // Cap mesh is a child of bone[0] — dispose it before removing the parent mesh
        const cap = this.bones[0].children[0];
        if (cap) cap.geometry.dispose();

        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.mesh.skeleton.dispose();
    }
}
