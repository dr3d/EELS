import * as THREE from 'three';

export class EntityEel {
    constructor(scene, startX, startZ, eelColor) {
        this.scene = scene;
        this.segments = [];
        this.numSegments = 30; // Much longer and serpentine!
        this.segmentDist = 0.15; // Tightly packed snake body
        
        // Eel materials (dark, highly specular void material)
        this.material = new THREE.MeshStandardMaterial({
            color: eelColor || 0x011111,
            metalness: 0.9,
            roughness: 0.2,
            emissive: 0x050105,
            emissiveIntensity: 0.2
        });

        // Thin serpentine head
        const headGeo = new THREE.ConeGeometry(0.1, 0.4, 8);
        headGeo.rotateX(Math.PI / 2); // Point forward along local Z
        
        // Body segments are smooth cylinders that perfectly trail the Z axis
        const bodyGeo = new THREE.CylinderGeometry(0.08, 0.08, this.segmentDist * 1.5, 8);
        bodyGeo.rotateX(Math.PI / 2);

        for (let i = 0; i < this.numSegments; i++) {
            const mesh = new THREE.Mesh(i === 0 ? headGeo : bodyGeo, this.material);
            mesh.position.set(startX, 0, startZ - (i * this.segmentDist));
            
            this.scene.add(mesh);
            this.segments.push(mesh);
        }

        // Navigation state
        this.target = new THREE.Vector3();
        this.speed = 2.0; 
        this.pickNewTarget();
        
        // Phasing offset so multiple eels don't pulse synchronously
        this.timeOffset = Math.random() * 1000;
    }

    pickNewTarget() {
        const head = this.segments[0];
        // Pick a random spot 10-20 units away
        const angle = Math.random() * Math.PI * 2;
        const dist = 10 + Math.random() * 10;
        this.target.set(
            head.position.x + Math.cos(angle) * dist,
            head.position.y, // Maintain spawn depth physically
            head.position.z + Math.sin(angle) * dist
        );
    }

    update(time, delta) {
        const head = this.segments[0];
        const dir = new THREE.Vector3().subVectors(this.target, head.position);
        const distToTarget = dir.length();

        // Arrived at target point, pick a new one
        if (distToTarget < 2.0) {
            this.pickNewTarget();
            dir.subVectors(this.target, head.position);
        }

        dir.normalize();
        
        // Generate a serpentine swerve vector perpendicular to the movement direction
        const swerveAxis = new THREE.Vector3(0, 1, 0); // Up
        const perpDir = dir.clone().cross(swerveAxis).normalize(); // Right vector
        
        // Wriggle horizontally like a snake
        const swerveAmount = Math.sin(time * 6.0 + this.timeOffset) * 0.6;
        
        // True movement is forward + perpendicular swerve
        const actualMoveDir = dir.clone().addScaledVector(perpDir, swerveAmount).normalize();

        // Propel head forward along actual wriggle path
        const currentSpeed = this.speed + Math.sin(time + this.timeOffset) * 1.5;
        head.position.addScaledVector(actualMoveDir, currentSpeed * delta);
        
        // Point head towards actual movement vector so lookAt matrix is pristine
        const lookTarget = head.position.clone().add(actualMoveDir);
        head.lookAt(lookTarget);

        // Dimensional warping (head stays mostly solid, just pulses)
        head.scale.setScalar(1.0 + Math.sin(time * 3.0 + this.timeOffset) * 0.2);

        // Update procedural inverse kinematics trailing segments
        for (let i = 1; i < this.numSegments; i++) {
            const current = this.segments[i];
            const leader = this.segments[i - 1]; // Node precisely in front
            
            // Physics drag to maintain strict segment distance (Inverse Kinematics)
            const followDir = new THREE.Vector3().subVectors(leader.position, current.position);
            const dist = followDir.length();
            
            if (dist > this.segmentDist) {
                followDir.normalize();
                current.position.copy(leader.position).sub(followDir.multiplyScalar(this.segmentDist));
                current.lookAt(leader.position); // Align seamlessly with leader
            }

            // Dimensional phasing: Body parts shrink to identical nothingness smoothly over time
            const phase = Math.sin(time * 2.0 + this.timeOffset + i * 0.5);
            const dimensionalScale = Math.max(0.001, (phase + 0.5));
            
            // Taper tail smoothly to a thin point
            let taper = 1.0 - (i / this.numSegments);
            current.scale.setScalar(dimensionalScale * taper * 1.2); 
        }
    }

    destroy() {
        for (const seg of this.segments) {
            this.scene.remove(seg);
            if (seg.geometry) seg.geometry.dispose();
        }
        this.segments = [];
    }
}
