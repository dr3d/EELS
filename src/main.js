import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { AudioSystem } from './AudioSystem.js';
import { MapGenerator } from './MapGenerator.js';

let camera, scene, renderer, controls;
let mapGenerator, audioSystem;
let prevTime = performance.now();
const velocity = new THREE.Vector3();
const direction = new THREE.Vector3();
let playerBaseY = 4.0;

// Movement state
let moveForward = false;
let moveBackward = false;
let moveLeft = false;
let moveRight = false;
let canJump = false;

init();
animate();

function init() {
  // Set up Scene, Renderer, and Camera
  scene = new THREE.Scene();
  // Sickly, heavy fog
  scene.background = new THREE.Color(0x302020);
  scene.fog = new THREE.FogExp2(0x302020, 0.08);

  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.y = 4; // Standing height

  renderer = new THREE.WebGLRenderer({ antialias: false }); // False antialias for a slightly crunchy PS1 look
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // Keep it a bit gritty
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.getElementById('app').appendChild(renderer.domElement);

  // Lighting (ambient and player aura)
  const ambientLight = new THREE.AmbientLight(0x202020); // Very dim white light
  scene.add(ambientLight);

  // Sickly aura light attached to the player to replace the dynamic map lights
  const playerLight = new THREE.PointLight(0xffdddd, 2, 30);
  camera.add(playerLight);
  scene.add(camera); // Camera must be added to scene if it holds lights

  // Map Generation
  mapGenerator = new MapGenerator(scene);
  
  // Immediately snap player height to the exact physical topography of spawn chunk (0,0)
  playerBaseY = mapGenerator.getFloorHeightAt(camera.position.x, camera.position.z) + 4.0;
  camera.position.y = playerBaseY;
  
  // Controls
  controls = new PointerLockControls(camera, document.body);

  const startScreen = document.getElementById('start-screen');

  startScreen.addEventListener('click', function () {
      controls.lock();
  });

  controls.addEventListener('lock', function () {
      startScreen.style.opacity = '0';
      setTimeout(() => startScreen.style.display = 'none', 2000);
      
      if (!audioSystem) {
        audioSystem = new AudioSystem();
      }
      audioSystem.start();
  });

  controls.addEventListener('unlock', function () {
      startScreen.style.display = 'flex';
      setTimeout(() => startScreen.style.opacity = '1', 10);
      if (audioSystem) audioSystem.stop();
  });

  // Movement events
  const onKeyDown = function ( event ) {
      switch ( event.code ) {
          case 'ArrowUp':
          case 'KeyW':
              moveForward = true;
              break;
          case 'ArrowLeft':
          case 'KeyA':
              moveLeft = true;
              break;
          case 'ArrowDown':
          case 'KeyS':
              moveBackward = true;
              break;
          case 'ArrowRight':
          case 'KeyD':
              moveRight = true;
              break;
      }
  };

  const onKeyUp = function ( event ) {
      switch ( event.code ) {
          case 'ArrowUp':
          case 'KeyW':
              moveForward = false;
              break;
          case 'ArrowLeft':
          case 'KeyA':
              moveLeft = false;
              break;
          case 'ArrowDown':
          case 'KeyS':
              moveBackward = false;
              break;
          case 'ArrowRight':
          case 'KeyD':
              moveRight = false;
              break;
      }
  };

  document.addEventListener( 'keydown', onKeyDown );
  document.addEventListener( 'keyup', onKeyUp );

  window.addEventListener( 'resize', onWindowResize );
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
  requestAnimationFrame(animate);

  const time = performance.now();

  if (controls.isLocked === true) {
      const delta = Math.min((time - prevTime) / 1000, 0.05);

      velocity.x -= velocity.x * 10.0 * delta;
      velocity.z -= velocity.z * 10.0 * delta;

      direction.z = Number(moveForward) - Number(moveBackward);
      direction.x = Number(moveRight) - Number(moveLeft);
      direction.normalize();

      if (moveForward || moveBackward) velocity.z -= direction.z * 40.0 * delta;
      if (moveLeft || moveRight) velocity.x -= direction.x * 40.0 * delta;

      controls.moveRight(-velocity.x * delta);
      controls.moveForward(-velocity.z * delta);

      // More natural pseudo-physics: snappy climb up, true gravity acceleration down!
      const targetFloorY = mapGenerator.getFloorHeightAt(camera.position.x, camera.position.z);
      const idealCameraY = targetFloorY + 4.0;
      
      if (idealCameraY > playerBaseY) {
          // Snappy response to step up over walls (simulates quickly lifting legs onto higher shelf)
          playerBaseY += (idealCameraY - playerBaseY) * 45.0 * delta; 
          velocity.y = 0;
      } else if (idealCameraY < playerBaseY) {
          // Simulated gravity falling down steps (feels heavy, not floaty)
          velocity.y -= 50.0 * delta; // Accelerate downward natively
          playerBaseY += velocity.y * delta;
          
          if (playerBaseY <= idealCameraY) {
              playerBaseY = idealCameraY; // hit the ground
              velocity.y = 0;
          }
      } else {
          velocity.y = 0;
      }
      
      let headBob = 0;
      const speed = Math.sqrt(velocity.x ** 2 + velocity.z ** 2);
      if (speed > 0.1) {
          headBob = Math.sin(time * 0.015) * 0.08; // subtle bob
          
          // Randomly trigger splash sound and interactive ripples while moving
          // (Only splash if we are in water, i.e., floor is sufficiently far below water surface 0.5)
          if (targetFloorY < 0.4 && audioSystem && Math.random() < 0.03) {
              audioSystem.triggerSplash();
              mapGenerator.addRipple(camera.position.x, camera.position.z, time * 0.001);
          }
      }
      
      camera.position.y = playerBaseY + headBob;

      // Keep player inside bounds (simple collision check could be added here, currently just free walking to test world generation)
  }

  // Geographic Corruption Map (Low frequency macro noise)
  // Combines two sine waves offset to create massive organic zones of absolute darkness (0.0 to 1.0)
  const noise1 = Math.sin(camera.position.x * 0.005) * Math.cos(camera.position.z * 0.005);
  const noise2 = Math.sin(camera.position.x * 0.01 + 43.1) * Math.cos(camera.position.z * 0.008 + 12.3);
  let corruption = (noise1 + noise2) * 0.5; // range ~ -1.0 to 1.0
  corruption = Math.max(0, Math.min(1, corruption + 0.3)); // Remap to focus peaks on 1.0
  
  // Dynamic Fog Palette Shifting
  const baseFogColor = new THREE.Color(0x302020);
  const corruptFogColor = new THREE.Color(0x111611); // Horrifying sludgy dark green
  scene.fog.color.copy(baseFogColor).lerp(corruptFogColor, corruption);
  scene.background.copy(scene.fog.color); // Screen clears to exact fog color
  
  // Fog gets extremely thick in hostile quadrants
  scene.fog.density = 0.05 + corruption * 0.08; 

  // Update procedural map with player position AND hostility map
  const dt = Math.min((time - prevTime) / 1000, 0.05);
  mapGenerator.update(camera.position, time * 0.001, corruption, dt);

  if (audioSystem && controls.isLocked) {
      // Audio natively groans as you enter a hostile coordinate
      audioSystem.update(time * 0.001, corruption);

      // Random extremely rare anomalous plink/dingle
      if (Math.random() < 0.002) {
          audioSystem.triggerDingle();
      }
  }

  prevTime = time;

  renderer.render(scene, camera);
}
