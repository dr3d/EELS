import * as THREE from 'three';
import { EntityEel } from './EntityEel.js';
import { config } from './config.js';

export class MapGenerator {
  constructor(scene) {
    this.scene = scene;
    this.rooms = new Map(); // key: "x,z"
    this.visitedChunks = new Map(); // Tracks visits to make hallucination anomalies disappear
    this.roomSize = 10;
    this.renderDistance = 4; // 4 rooms in each dir
    
    this.createTileTexture();

    // Light Pooling System
    this.lights = [];
    this.lightPool = [];
    for(let i=0; i<15; i++) {
        const l = new THREE.PointLight(0xaaddcc, 2, 25); // Slightly blueish/green dim damp light
        l.position.set(0, -999, 0); // Hide initially beneath map
        this.scene.add(l);
        this.lightPool.push(l);
    }

    this.anomalyMaterials = [];
    const anomalyNames = [
        'banana', 'chair', 'toaster', 'trash_can', 'old_tv', 
        'rubber_duck', 'shopping_cart', 'mannequin', 'gramophone'
    ];
    
    anomalyNames.forEach(name => {
        this.loadChromaSprite(`/assets/${name}.png`).then(mat => this.anomalyMaterials.push(mat));
    });
    
    this.activeEels = []; // tracking live eels
    this.activeAnomalies = []; // tracking live anomaly sprites for gaze detection
    this.vanishedAnomalyChunks = new Set(); // chunks where the anomaly was gazed away — stays gone
    
    // Base tile material with slightly sickly tone
    this.wallMaterial = new THREE.MeshStandardMaterial({ 
      map: this.tileTexture,
      color: 0xcdbbbb, // pale pink/gray vibe
      roughness: 0.1,
      metalness: 0.1,
    });

    this.floorMaterial = new THREE.MeshStandardMaterial({
      map: this.tileTexture,
      color: 0xffffff, // Pure bright white tiles for the floor under the water
      roughness: 0.2, 
      metalness: 0.0,
    });

    // Create the "Water" surface with physical transparency and interactive waves
    const waterGeo = new THREE.PlaneGeometry(100, 100, 200, 200); // Dense grid for vertex deformation
    
    this.waterUniforms = {
      time: { value: 0 },
      ripples: { value: [] }, // Array of Vector3 (x, z, timeStarted)
      rippleCount: { value: 0 },
      color: { value: new THREE.Color(0x051b1b) }
    };

    // Pre-fill ripples array with safe empty vectors
    for(let i = 0; i < 20; i++) this.waterUniforms.ripples.value.push(new THREE.Vector3(0,0,-999));

    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x22aadd,       // Bright swimming pool cyan dye
      metalness: 0.8,        // Highly reflective
      roughness: 0.1,        
      transparent: true,
      opacity: 0.45,         // Much more transparent so the white floor pops
      normalMap: this.createWaterNormal(),
      normalScale: new THREE.Vector2(1.5, 1.5) // Harder normal ripples to catch more light
    });

    // Surgically inject interactive physics into the standard shader
    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.time = this.waterUniforms.time;
      shader.uniforms.ripples = this.waterUniforms.ripples;
      shader.uniforms.rippleCount = this.waterUniforms.rippleCount;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `
        #include <common>
        uniform float time;
        uniform vec3 ripples[20];
        uniform int rippleCount;
        `
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        vec3 transformed = vec3( position );
        vec4 worldPos = modelMatrix * vec4( position, 1.0 );
        
        float elevation = sin(worldPos.x * 0.5 + time) * 0.05 + cos(worldPos.z * 0.5 + time) * 0.05;

        for(int i = 0; i < 20; i++) {
             if (i >= rippleCount) break;
             vec3 r = ripples[i];
             float dist = distance(worldPos.xz, r.xy); 
             float age = time - r.z;
             
             if (age > 0.0 && age < 4.0) {
                 float ring = max(0.0, 1.0 - abs(dist - age * 3.0));
                 float wave = sin((dist - age * 3.0) * 8.0);
                 elevation += wave * ring * (1.0 - (age / 4.0)) * 0.3;
             }
        }
        
        transformed.z += elevation; // Plane unrotated uses z as up
        `
      );
    };

    this.waterPlane = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterPlane.rotation.x = -Math.PI / 2;
    this.waterPlane.position.y = 0.5; // knee deep
    this.scene.add(this.waterPlane);

    // Shared Geometries to prevent memory pressure.
    // Using deep BoxGeometries for floors and ceilings ensures that stepped vertical gaps between rooms map perfectly as tiled walls!
    this.sharedFloorGeo = new THREE.BoxGeometry(this.roomSize, 20, this.roomSize);
    this.sharedCeilingGeo = new THREE.BoxGeometry(this.roomSize, 20, this.roomSize);
    this.sharedPillarGeo = new THREE.BoxGeometry(2, this.roomSize * 0.8, 2);
    this.sharedWallGeoX = new THREE.BoxGeometry(this.roomSize, this.roomSize * 0.8, 1);
    this.sharedWallGeoZ = new THREE.BoxGeometry(1, this.roomSize * 0.8, this.roomSize);
  }

  createTileTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // Base background
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(0, 0, 512, 512);

    // Draw grid of tiles
    const tileSize = 64;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#666';

    for (let x = 0; x <= 512; x += tileSize) {
      for (let y = 0; y <= 512; y += tileSize) {
        ctx.strokeRect(x, y, tileSize, tileSize);
        // Add subtle dirt
        if (Math.random() > 0.8) {
            ctx.fillStyle = 'rgba(100,80,80,0.1)';
            ctx.fillRect(x, y, tileSize, tileSize);
        }
      }
    }

    this.tileTexture = new THREE.CanvasTexture(canvas);
    this.tileTexture.wrapS = THREE.RepeatWrapping;
    this.tileTexture.wrapT = THREE.RepeatWrapping;
    this.tileTexture.repeat.set(4, 4); // repeat 4 times across the room
    this.tileTexture.minFilter = THREE.NearestFilter; // crunchy PS1 texture look
    this.tileTexture.magFilter = THREE.NearestFilter;
  }

  createWaterNormal() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    
    const imgData = ctx.createImageData(256, 256);
    for (let x = 0; x < 256; x++) {
      for (let y = 0; y < 256; y++) {
        const i = (x + y * 256) * 4;
        // Smooth rolling wave patterns instead of harsh static noise
        const waveX = Math.sin(x * 0.05) * Math.cos(y * 0.05) * 60;
        const waveY = Math.cos(x * 0.05) * Math.sin(y * 0.05) * 60;
        
        imgData.data[i] = 127 + waveX;       // R (X Slope)
        imgData.data[i+1] = 127 + waveY;     // G (Y Slope)
        imgData.data[i+2] = 255;             // B (Z Flat)
        imgData.data[i+3] = 255;             // A
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const normalTex = new THREE.CanvasTexture(canvas);
    normalTex.wrapS = THREE.RepeatWrapping;
    normalTex.wrapT = THREE.RepeatWrapping;
    normalTex.repeat.set(30, 30); // Scale normal bumps across the plane
    return normalTex;
  }

  loadChromaSprite(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = url;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width; canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;
        // Aggressive Chroma Key to obliterate green bounds and halos
        for (let i = 0; i < data.length; i += 4) {
          // If green channel dominates red and blue, it's part of the green screen
          if (data[i+1] > data[i] + 30 && data[i+1] > data[i+2] + 30) {
            data[i+3] = 0; // Alpha to 0
          }
        }
        ctx.putImageData(imgData, 0, 0);
        const tex = new THREE.CanvasTexture(canvas);
        tex.minFilter = THREE.NearestFilter; // keep it crunchy
        
        // Enforce alphaTest to prevent transparent quads from clashing with the depth buffer
        resolve(new THREE.SpriteMaterial({ 
            map: tex, 
            color: 0xffffff, 
            fog: true,
            transparent: true,
            alphaTest: 0.5
        }));
      };
    });
  }

  update(playerPos, time, corruption, dt = 0.016) {
    // Dynamically lerp environment palette materials based on geographic hostility!
    const baseFloor = new THREE.Color(0xffffff);
    const corruptFloor = new THREE.Color(0x445544);
    this.floorMaterial.color.copy(baseFloor).lerp(corruptFloor, corruption);

    const baseWall = new THREE.Color(0xcdbbbb);
    const corruptWall = new THREE.Color(0x554433); // Rusted brown
    this.wallMaterial.color.copy(baseWall).lerp(corruptWall, corruption);

    // Water naturally turns darker and murkier as you enter deep zones
    const baseWater = new THREE.Color(0x22aadd);
    const corruptWater = new THREE.Color(0x051b1b);
    this.waterMat.color.copy(baseWater).lerp(corruptWater, corruption);
    
    // Keep water plane centered on player so it feels infinite
    this.waterPlane.position.x = playerPos.x;
    this.waterPlane.position.z = playerPos.z;

    this.waterUniforms.time.value = time;
    if (this.waterMat.normalMap) {
        this.waterMat.normalMap.offset.x = time * 0.05;
        this.waterMat.normalMap.offset.y = time * 0.08;
    }

    // Fade anomalies in from fog — they emerge, never just appear
    for (const a of this.activeAnomalies) {
      if (a.sprite.visible && a.sprite.material.opacity < 1) {
        a.sprite.material.opacity = Math.min(1, a.sprite.material.opacity + dt * 0.25); // ~4s full emerge
      }
    }

    // Eel simulation physics update
    for (let i = this.activeEels.length - 1; i >= 0; i--) {
        const eel  = this.activeEels[i];
        eel.update(time, dt);

        // Snap head Y to floor so eel hugs the terrain
        const head    = eel.getHeadPosition();
        const targetY = this.getFloorHeightAt(head.x, head.z) + 0.5;
        head.y += (targetY - head.y) * 8.0 * dt;

        // Keep nav target on physical plane
        eel.target.y = this.getFloorHeightAt(eel.target.x, eel.target.z) + 0.5;

        // Despawn eels that wander very far away
        if (head.distanceTo(playerPos) > this.roomSize * (this.renderDistance + 3)) {
            eel.destroy();
            this.activeEels.splice(i, 1);
        }
    }

    // chunk generation
    const currentChunkX = Math.floor(playerPos.x / this.roomSize);
    const currentChunkZ = Math.floor(playerPos.z / this.roomSize);

    // Remove far chunks
    const toDelete = [];
    for (const [key, mesh] of this.rooms.entries()) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - currentChunkX) > this.renderDistance + 1 ||
          Math.abs(cz - currentChunkZ) > this.renderDistance + 1) {
          this.scene.remove(mesh);
          
          // Return light to pool if this chunk held one
          if (mesh.userData.light) {
              mesh.userData.light.position.set(0, -999, 0); // Hide it
              this.lightPool.push(mesh.userData.light);
          }
          
          toDelete.push(key);
      }
    }
    toDelete.forEach(k => {
      this.rooms.delete(k);
      this.activeAnomalies = this.activeAnomalies.filter(a => a.key !== k);
    });

    // Add new chunks near player
    for (let x = -this.renderDistance; x <= this.renderDistance; x++) {
      for (let z = -this.renderDistance; z <= this.renderDistance; z++) {
        const cx = currentChunkX + x;
        const cz = currentChunkZ + z;
        const key = `${cx},${cz}`;

        if (!this.rooms.has(key)) {
            this.generateChunk(cx, cz, key, corruption);
        }
      }
    }
  }

  markAnomalyVanished(key) {
    this.vanishedAnomalyChunks.add(key);
  }

  forceSpawnEels(playerX, playerZ) {
    const cx = Math.round(playerX / this.roomSize);
    const cz = Math.round(playerZ / this.roomSize);
    const floorHeight = this.getHeightProfile(cx, cz).floor;
    const hue   = Math.random() * 0.1 + 0.5;
    const sizes = [1.0, 1.0, 0.42]; // two adults, one baby
    for (let e = 0; e < sizes.length; e++) {
      const angle = (e / sizes.length) * Math.PI * 2 + Math.random() * 0.5;
      const dist  = 8 + Math.random() * 6;
      const eelX  = playerX + Math.cos(angle) * dist;
      const eelZ  = playerZ + Math.sin(angle) * dist;
      const col   = new THREE.Color().setHSL(hue, 1.0, sizes[e] < 0.6 ? 0.18 : 0.12);
      const eel   = new EntityEel(this.scene, eelX, eelZ, col, sizes[e]);
      const depthY = floorHeight + 0.5;
      eel.getHeadPosition().y = depthY;
      eel.target.y = depthY;
      this.activeEels.push(eel);
    }
  }

  broadcastSplash(x, z) {
    for (const eel of this.activeEels) {
      const head = eel.getHeadPosition();
      const dx = head.x - x;
      const dz = head.z - z;
      if (dx * dx + dz * dz < 900) { // 30-unit awareness radius
        eel.setHuntTarget(x, z);
      }
    }
  }

  getNearestEelDistance(playerPos) {
    let minDist = Infinity;
    for (const eel of this.activeEels) {
      const d = eel.getHeadPosition().distanceTo(playerPos);
      if (d < minDist) minDist = d;
    }
    return minDist;
  }

  addRipple(x, z, time) {
    const ripples = this.waterUniforms.ripples.value;
    const index = this.waterUniforms.rippleCount.value % 20;
    ripples[index].set(x, z, time);
    if (this.waterUniforms.rippleCount.value < 20) {
        this.waterUniforms.rippleCount.value++;
    }
  }

  // Consistent random generator based on coordinates for permanent walls
  getPseudoRandom(x, z) {
      let seed = Math.abs((x * 73856093) ^ (z * 19349663));
      return (seed % 1000) / 1000;
  }

  // Anomalies change based on how many times you've witnessed this chunk
  getAnomalyRandom(x, z, visits) {
      let seed = Math.abs((x * 7385 + visits * 4721) ^ (z * 19349));
      return (seed % 1000) / 1000;
  }

  getHeightProfile(cx, cz) {
      // 2D macro-noise for regions. Increased sine frequency so you don't just walk up an endless hill.
      // Now it oscillates rapidly into sinkholes and peaks within just a few chunks.
      const noise1 = Math.sin(cx * 0.4) * Math.cos(cz * 0.4);
      const noise2 = Math.sin(cx * 0.7 + 43.1) * Math.cos(cz * 0.5 + 12.3);
      let val = (noise1 + noise2) * 0.5; // roughly -1.0 to 1.0

      // Quantize the wave into moderate shelves (0.75 units each -> approx 2.5 feet per step)
      // This hits the sweet spot between the massive cliffs and tiny curbs.
      let floorSteps = Math.round(val * 6) * 0.75;
      
      let ceiling = floorSteps + 8;

      const rand = this.getPseudoRandom(cx, cz);
      
      // Local variations only applied to ceilings safely
      if (rand > 0.9) ceiling += 8; // massive vertical halls
      if (rand < 0.1) ceiling -= 2; // claustrophobic dips
      
      return { floor: floorSteps, ceiling: ceiling };
  }

  getFloorHeightAt(x, z) {
      const cx = Math.round(x / this.roomSize);
      const cz = Math.round(z / this.roomSize);
      
      let baseHeight = this.getHeightProfile(cx, cz).floor;
      
      // Calculate local coordinates within chunk
      const localX = x - cx * this.roomSize;
      const localZ = z - cz * this.roomSize;
      
      // Mathematically interpolate the exact theoretical Y-plane of our physical ramps
      // without needing raycasting. Check the ±X boundaries.
      if (localX > 2.0 && Math.abs(localZ) < 2.0) {
          const heightX = this.getHeightProfile(cx + 1, cz).floor;
          if (heightX !== baseHeight && this.getPseudoRandom(cx + 1, cz + 1) > 0.5) {
              const t = (localX - 2.0) / 6.0;
              return baseHeight + (heightX - baseHeight) * t + 0.25;
          }
      } else if (localX < -2.0 && Math.abs(localZ) < 2.0) {
          const heightX = this.getHeightProfile(cx - 1, cz).floor;
          if (heightX !== baseHeight && this.getPseudoRandom(cx, cz + 1) > 0.5) {
              const t = (-2.0 - localX) / 6.0;
              return baseHeight + (heightX - baseHeight) * t + 0.25;
          }
      }
      
      // Check the ±Z boundaries.
      if (localZ > 2.0 && Math.abs(localX) < 2.0) {
          const heightZ = this.getHeightProfile(cx, cz + 1).floor;
          if (heightZ !== baseHeight && this.getPseudoRandom(cx + 2, cz + 2) > 0.5) {
              const t = (localZ - 2.0) / 6.0;
              return baseHeight + (heightZ - baseHeight) * t + 0.25;
          }
      } else if (localZ < -2.0 && Math.abs(localX) < 2.0) {
          const heightZ = this.getHeightProfile(cx, cz - 1).floor;
          if (heightZ !== baseHeight && this.getPseudoRandom(cx + 2, cz + 1) > 0.5) {
              const t = (-2.0 - localZ) / 6.0;
              return baseHeight + (heightZ - baseHeight) * t + 0.25;
          }
      }
      
      return baseHeight;
  }

  generateChunk(cx, cz, key, corruption = 0) {
    // Memory engine updates chunk tally
    const visits = (this.visitedChunks.get(key) || 0) + 1;
    this.visitedChunks.set(key, visits);

    const group = new THREE.Group();
    group.position.set(cx * this.roomSize, 0, cz * this.roomSize);

    const profile = this.getHeightProfile(cx, cz);
    let floorHeight = profile.floor;
    let ceilingHeight = profile.ceiling;
    
    // Floor Box (eliminates vertical gaps between chunks of different heights!)
    const floor = new THREE.Mesh(this.sharedFloorGeo, this.floorMaterial);
    floor.position.y = floorHeight - 10;
    group.add(floor);

    // Ceiling Box
    const ceiling = new THREE.Mesh(this.sharedCeilingGeo, this.wallMaterial);
    ceiling.position.y = ceilingHeight + 10; 
    group.add(ceiling);

    const rand = this.getPseudoRandom(cx, cz);
    
    // Determine Ramp Generation on Positive Boundaries to stitch steps natively
    const heightX = this.getHeightProfile(cx + 1, cz).floor;
    const hasXRamp = (heightX !== floorHeight && this.getPseudoRandom(cx + 1, cz + 1) > 0.5);
    if (hasXRamp) {
        const deltaY = heightX - floorHeight;
        const hyp = Math.sqrt(deltaY * deltaY + 36.0);  // 6x span
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(hyp, 0.5, 4), this.floorMaterial);
        ramp.position.set(5, (floorHeight + heightX) / 2 + 0.25, 0);
        ramp.rotation.z = Math.atan2(deltaY, 6);
        group.add(ramp);
    }
    
    const heightZ = this.getHeightProfile(cx, cz + 1).floor;
    const hasZRamp = (heightZ !== floorHeight && this.getPseudoRandom(cx + 2, cz + 2) > 0.5);
    if (hasZRamp) {
        const deltaY = heightZ - floorHeight;
        const hyp = Math.sqrt(deltaY * deltaY + 36.0); 
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(4, 0.5, hyp), this.floorMaterial); 
        ramp.position.set(0, (floorHeight + heightZ) / 2 + 0.25, 5);
        ramp.rotation.x = -Math.atan2(deltaY, 6);
        group.add(ramp);
    }
    
    // Stretch/Squish walls dynamically to prevent gaps when floor and ceiling warp
    const chunkHeight = ceilingHeight - floorHeight;
    const scaleY = chunkHeight / (this.roomSize * 0.8);
    const midY = floorHeight + (chunkHeight / 2);

    if (rand > 0.5) {
        // pillar in center
        const pillar = new THREE.Mesh(this.sharedPillarGeo, this.wallMaterial);
        pillar.position.set(0, midY, 0);
        pillar.scale.set(1, scaleY, 1);
        group.add(pillar);
    }
    
    // Occasional wall separating spaces (Ensure we don't spawn a blocking wall if there's a ramp natively passing through here!)
    if (rand > 0.8 && !hasZRamp) {
        const wall = new THREE.Mesh(this.sharedWallGeoX, this.wallMaterial);
        wall.position.set(0, midY, this.roomSize / 2 - 0.5);
        wall.scale.set(1, scaleY, 1);
        group.add(wall);
    } else if (rand < 0.2 && !hasXRamp) {
        const wall = new THREE.Mesh(this.sharedWallGeoZ, this.wallMaterial);
        wall.position.set(this.roomSize / 2 - 0.5, midY, 0);
        wall.scale.set(1, scaleY, 1);
        group.add(wall);
    }

    // Lights removed from chunks to prevent shader recompilation stutters. 
    // They will be replaced with a player-attached aura in main.js.

    // Anomaly spawn: deterministic per chunk, rate driven by config, permanently remembered
    const anomalyRand = this.getPseudoRandom(cx * 3, cz * 7);
    const hasAnomaly = anomalyRand > (1 - config.anomalyRate) && !this.vanishedAnomalyChunks.has(key);

    if (hasAnomaly && this.anomalyMaterials.length > 0) {
        const matIndex = Math.floor(this.getPseudoRandom(cx + 1, cz - 1) * this.anomalyMaterials.length);

        // Clone the material so this sprite fades independently (shared materials can't have per-sprite opacity)
        const spriteMat = this.anomalyMaterials[matIndex].clone();
        spriteMat.opacity = 0;       // starts invisible — emerges from the fog
        spriteMat.alphaTest = 0.05;  // lenient threshold so the fade actually works

        const anomaly = new THREE.Sprite(spriteMat);
        
        // Let's create some deterministic logic for size/placement using the seed
        const sizeSeed = this.getPseudoRandom(cx * 2, cz * 3);
        const floatSeed = this.getPseudoRandom(cx * 5, cz * 7);
        
        // vary scale based on seed: usually 2 to 5
        const scale = 2.0 + sizeSeed * 3.0;
        anomaly.scale.set(scale, scale, 1);

        // Disperse vertically: 30% on floor, 20% on ceiling, 50% floating randomly anywhere in the room's height
        let heightOffset = scale / 2.0; // Sitting on floor baseline
        if (floatSeed > 0.8) {
            // Snapped to ceiling
            heightOffset = chunkHeight - (scale / 2.0);
        } else if (floatSeed > 0.3) {
            // Floating wildly anywhere in between
            const floatRange = Math.max(0, chunkHeight - scale);
            heightOffset = scale / 2.0 + ((floatSeed - 0.3) / 0.5) * floatRange;
        }

        const posX = (this.getPseudoRandom(cx, cz) - 0.5) * (this.roomSize - 3);
        const posZ = (this.getPseudoRandom(cx+3, cz+3) - 0.5) * (this.roomSize - 3);
        
        anomaly.position.set(posX, floorHeight + heightOffset, posZ);
        group.add(anomaly);
        this.activeAnomalies.push({ sprite: anomaly, key, gazeTime: 0 });
    }

    // Attach pooled light strategically to randomly light up rooms without breaking rendering
    if (rand > 0.4 && this.lightPool.length > 0) {
        const light = this.lightPool.pop();
        // Since group is moved to (cx * roomSize), absolute position for light is:
        light.position.set(cx * this.roomSize, this.roomSize * 0.7, cz * this.roomSize);
        group.userData.light = light; // Store ref to return to pool
    }

    // Spawn dimensional eels organically in corrupt zones
    if (corruption > config.eelThreshold && rand < config.eelChance && this.activeEels.length < config.eelMax) {
        // Pod: 1-2 adults + 1-2 babies. Shared hue, babies slightly lighter shade.
        const hue      = Math.random() * 0.1 + 0.5;
        const adultCol = new THREE.Color().setHSL(hue, 1.0, 0.12);
        const babyCol  = new THREE.Color().setHSL(hue, 0.9, 0.18);
        // [sizeScale, color] pairs — two adults, one baby
        const pod = [
            [1.0,  adultCol],
            [1.0,  adultCol],
            [0.42, babyCol],
        ];
        for (const [scale, color] of pod) {
           const eelX   = cx * this.roomSize + (Math.random() - 0.5) * 5;
           const eelZ   = cz * this.roomSize + (Math.random() - 0.5) * 5;
           const eel    = new EntityEel(this.scene, eelX, eelZ, color, scale);
           const depthY = floorHeight + 0.5;
           eel.getHeadPosition().y = depthY;
           eel.target.y = depthY;
           this.activeEels.push(eel);
        }
    }

    this.scene.add(group);
    this.rooms.set(key, group);
  }
}
