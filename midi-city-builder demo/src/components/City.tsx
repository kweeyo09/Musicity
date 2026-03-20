import { useRef, useMemo, useLayoutEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Edges, Line } from '@react-three/drei';
import * as THREE from 'three';

interface BuildingProps {
  data: {
    x: number;
    z: number;
    width: number;
    height: number;
    depth: number;
    shapeVertices: number;
    color: string;
  };
}

interface BridgeProps {
  data: {
    start: { x: number, y: number, z: number };
    end: { x: number, y: number, z: number };
  };
}

function Bridge({ data }: BridgeProps) {
  const { start, end } = data;
  const ref = useRef<THREE.Mesh>(null);
  
  const distance = useMemo(() => {
    return new THREE.Vector3(start.x, start.y, start.z).distanceTo(new THREE.Vector3(end.x, end.y, end.z));
  }, [start, end]);

  const midPoint = useMemo(() => {
    return [(start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2];
  }, [start, end]);

  useLayoutEffect(() => {
    if (ref.current) {
      ref.current.position.set(midPoint[0], midPoint[1], midPoint[2]);
      ref.current.lookAt(end.x, end.y, end.z);
    }
  }, [midPoint, end]);

  return (
    <group>
      {/* Futuristic Wireframe Bridge */}
      <mesh ref={ref}>
        <boxGeometry args={[0.4, 0.4, distance]} />
        <meshBasicMaterial color="#8F3B32" transparent opacity={0.4} />
        <Edges scale={1.05} threshold={15} color="#7A5B79" />
        {/* Inner wireframe cross-bracing illusion */}
        <Edges scale={0.8} threshold={15} color="#8F3B32" />
        <Edges scale={0.5} threshold={15} color="#8F3B32" />
      </mesh>
      
      {/* Nodes at the ends */}
      <mesh position={[start.x, start.y, start.z]}>
        <sphereGeometry args={[0.15, 8, 8]} />
        <meshBasicMaterial color="#8F3B32" />
      </mesh>
      <mesh position={[end.x, end.y, end.z]}>
        <sphereGeometry args={[0.15, 8, 8]} />
        <meshBasicMaterial color="#8F3B32" />
      </mesh>
    </group>
  );
}

function Building({ data }: BuildingProps) {
  const groupRef = useRef<THREE.Group>(null);
  
  // Animate the building growing from the ground
  useFrame((state, delta) => {
    if (groupRef.current) {
      if (groupRef.current.scale.y < 1) {
        groupRef.current.scale.y = THREE.MathUtils.lerp(groupRef.current.scale.y, 1, 0.05);
      }
    }
  });

  // Generate the complex modular geometric building block
  const { panels, voids, greenCubes, orangePipes, nodes, lines, coreProps } = useMemo(() => {
    const sizeX = Math.max(2, Math.floor(data.width * 1.5));
    const sizeZ = Math.max(2, Math.floor(data.depth * 1.5));
    const sizeY = Math.max(2, Math.floor(data.height * 0.8));
    const blockSize = 1.5;

    const offsetX = (sizeX * blockSize) / 2 - (blockSize / 2);
    const offsetZ = (sizeZ * blockSize) / 2 - (blockSize / 2);

    const p = [];
    const v = [];
    const gc = [];
    const op = [];
    const n = [];
    const l = [];

    const gridMap = new Set();
    const validBlocks = [];
    const outerBlocks = [];

    for (let x = 0; x < sizeX; x++) {
      for (let y = 0; y < sizeY; y++) {
        for (let z = 0; z < sizeZ; z++) {
          const px = x * blockSize - offsetX;
          const py = y * blockSize + (blockSize / 2);
          const pz = z * blockSize - offsetZ;

          // Shape filtering based on shapeVertices
          if (data.shapeVertices === 6 || data.shapeVertices === 8) {
            const dist = Math.sqrt(px * px + pz * pz);
            const maxDist = Math.max(offsetX, offsetZ) * 1.0;
            if (dist > maxDist) continue;
          } else if (data.shapeVertices === 3) {
            // Triangle shape (diagonal cut)
            if (px + pz > Math.max(offsetX, offsetZ) * 0.2) continue;
          }

          gridMap.add(`${x},${y},${z}`);
          validBlocks.push({x, y, z, px, py, pz});
        }
      }
    }

    validBlocks.forEach(block => {
      const {x, y, z} = block;
      
      // Determine if it's an outer block by checking neighbors
      const isOuter = 
        !gridMap.has(`${x-1},${y},${z}`) ||
        !gridMap.has(`${x+1},${y},${z}`) ||
        !gridMap.has(`${x},${y-1},${z}`) ||
        !gridMap.has(`${x},${y+1},${z}`) ||
        !gridMap.has(`${x},${y},${z-1}`) ||
        !gridMap.has(`${x},${y},${z+1}`);

      if (isOuter) {
        outerBlocks.push(block);
      }
    });

    // Pick exactly 1 random void (or fewer if there are less than 1 outer blocks)
    const voidIndices = new Set();
    const numVoids = Math.min(1, outerBlocks.length);
    while(voidIndices.size < numVoids) {
      voidIndices.add(Math.floor(Math.random() * outerBlocks.length));
    }

    outerBlocks.forEach((block, index) => {
      const {px, py, pz} = block;
      
      if (voidIndices.has(index)) {
        // Void (Black Face)
        v.push([px, py, pz]);
        if (Math.random() > 0.5) {
          // Green cube inside void
          gc.push([px + (Math.random()-0.5)*0.2, py + (Math.random()-0.5)*0.2, pz + (Math.random()-0.5)*0.2]);
        } else {
          // Orange pipe inside void
          op.push([px, py, pz]);
        }
      } else {
        // Panel (Blueprint Blue)
        p.push([px, py, pz]);
        // Add nodes at vertices of this panel
        n.push([px - blockSize/2, py - blockSize/2, pz - blockSize/2]);
        n.push([px + blockSize/2, py + blockSize/2, pz + blockSize/2]);
      }
    });

    // Generate random intersecting lines extending outward
    const lineColors = ['#E863B4', '#8F3B32', '#ADD64D']; // Blossom Pink, Terracotta Branch, Electric Jade
    for (let i = 0; i < 15; i++) {
        const startNode = n[Math.floor(Math.random() * n.length)];
        if (!startNode) continue;
        const endPoint = [
            startNode[0] + (Math.random() - 0.5) * 6,
            startNode[1] + (Math.random() - 0.5) * 6,
            startNode[2] + (Math.random() - 0.5) * 6
        ];
        l.push({ start: startNode, end: endPoint, color: lineColors[Math.floor(Math.random() * lineColors.length)] });
    }

    const coreProps = {
      radius: Math.max(sizeX, sizeZ) * 0.25,
      height: sizeY * blockSize
    };

    return { panels: p, voids: v, greenCubes: gc, orangePipes: op, nodes: n, lines: l, coreProps };
  }, [data.width, data.height, data.depth, data.shapeVertices]);

  return (
    <group ref={groupRef} position={[data.x, 0, data.z]} scale={[1, 0.01, 1]}>
      {/* Central Core */}
      <mesh position={[0, coreProps.height / 2, 0]}>
        {data.shapeVertices === 4 ? (
          <boxGeometry args={[coreProps.radius * 2, coreProps.height, coreProps.radius * 2]} />
        ) : (
          <cylinderGeometry args={[coreProps.radius, coreProps.radius, coreProps.height, data.shapeVertices]} />
        )}
        <meshBasicMaterial color={data.color} />
        <Edges scale={1.01} threshold={15} color="#E863B4" />
      </mesh>

      {/* Panels */}
      {panels.map((pos, i) => (
        <mesh key={`p-${i}`} position={[pos[0], pos[1], pos[2]]}>
          {data.shapeVertices === 4 ? (
            <boxGeometry args={[1.45, 1.45, 1.45]} />
          ) : (
            <cylinderGeometry args={[0.8, 0.8, 1.45, data.shapeVertices]} />
          )}
          <meshBasicMaterial color={data.color} />
          <Edges scale={1.05} threshold={15} color="#E863B4" />
        </mesh>
      ))}

      {/* Voids (Charcoal Black cutaways) */}
      {voids.map((pos, i) => (
        <mesh key={`v-${i}`} position={[pos[0], pos[1], pos[2]]}>
          {data.shapeVertices === 4 ? (
            <boxGeometry args={[1.4, 1.4, 1.4]} />
          ) : (
            <cylinderGeometry args={[0.75, 0.75, 1.4, data.shapeVertices]} />
          )}
          <meshBasicMaterial color="#7A5B79" />
        </mesh>
      ))}

      {/* Green Cubes inside voids */}
      {greenCubes.map((pos, i) => (
        <mesh key={`gc-${i}`} position={[pos[0], pos[1], pos[2]]}>
          <boxGeometry args={[0.5, 0.5, 0.5]} />
          <meshBasicMaterial color="#E863B4" />
          <Edges scale={1.05} threshold={15} color="#7A5B79" />
        </mesh>
      ))}

      {/* Orange Pipes inside voids */}
      {orangePipes.map((pos, i) => (
        <mesh key={`op-${i}`} position={[pos[0], pos[1], pos[2]]} rotation={[Math.random() * Math.PI, Math.random() * Math.PI, 0]}>
          <cylinderGeometry args={[0.1, 0.1, 1.5, 8]} />
          <meshBasicMaterial color="#8F3B32" />
          <Edges scale={1.05} threshold={15} color="#7A5B79" />
        </mesh>
      ))}

      {/* Neon Green Nodes */}
      {nodes.map((pos, i) => (
        <mesh key={`n-${i}`} position={[pos[0], pos[1], pos[2]]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color="#E863B4" />
        </mesh>
      ))}

      {/* Intersecting Lines */}
      {lines.map((line, i) => (
        <Line 
          key={`l-${i}`} 
          points={[line.start as [number, number, number], line.end as [number, number, number]]} 
          color={line.color} 
          lineWidth={1} 
        />
      ))}
    </group>
  );
}

interface GodzillaProps {
  data: {
    x: number;
    z: number;
    angle: number;
  };
}

function Godzilla({ data }: GodzillaProps) {
  const ref = useRef<THREE.Group>(null);
  
  useFrame((state) => {
    if (ref.current) {
      ref.current.position.y = Math.sin(state.clock.elapsedTime * 2) * 0.2;
    }
  });

  return (
    <group position={[data.x, 0, data.z]} rotation={[0, data.angle, 0]} scale={1.5}>
      <group ref={ref}>
        {/* Body */}
        <mesh position={[0, 2, 0]}>
          <boxGeometry args={[1.5, 3, 1]} />
          <meshBasicMaterial color="#3C1414" />
          <Edges scale={1.05} threshold={15} color="#ADD64D" />
        </mesh>
        {/* Head */}
        <mesh position={[0, 4, 0.5]}>
          <boxGeometry args={[0.8, 0.8, 1]} />
          <meshBasicMaterial color="#3C1414" />
          <Edges scale={1.05} threshold={15} color="#ADD64D" />
        </mesh>
        {/* Tail */}
        <mesh position={[0, 1, -1.5]} rotation={[Math.PI / 4, 0, 0]}>
          <cylinderGeometry args={[0.1, 0.5, 3, 4]} />
          <meshBasicMaterial color="#3C1414" />
          <Edges scale={1.05} threshold={15} color="#ADD64D" />
        </mesh>
        {/* Spikes */}
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} position={[0, 1 + i, -0.6]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.4, 0.4, 0.4]} />
            <meshBasicMaterial color="#ADD64D" />
          </mesh>
        ))}
      </group>
    </group>
  );
}

interface PoleProps {
  data: {
    id: string;
    x: number;
    z: number;
    type: 'telephone' | 'tower';
  };
}

function Pole({ data }: PoleProps) {
  if (data.type === 'telephone') {
    return (
      <group position={[data.x, 0, data.z]}>
        {/* Main pole */}
        <mesh position={[0, 4, 0]}>
          <cylinderGeometry args={[0.1, 0.15, 8, 8]} />
          <meshBasicMaterial color="#7A5B79" />
        </mesh>
        {/* Crossbars */}
        <mesh position={[0, 7, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.05, 0.05, 3, 8]} />
          <meshBasicMaterial color="#7A5B79" />
        </mesh>
        <mesh position={[0, 6, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.05, 0.05, 2.5, 8]} />
          <meshBasicMaterial color="#7A5B79" />
        </mesh>
        {/* Wires/Insulators */}
        <mesh position={[-1.2, 7.2, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.4, 8]} />
          <meshBasicMaterial color="#8F3B32" />
        </mesh>
        <mesh position={[1.2, 7.2, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.4, 8]} />
          <meshBasicMaterial color="#8F3B32" />
        </mesh>
      </group>
    );
  } else {
    return (
      <group position={[data.x, 0, data.z]}>
        {/* Radio Tower */}
        <mesh position={[0, 6, 0]}>
          <cylinderGeometry args={[0.05, 0.4, 12, 4]} />
          <meshBasicMaterial color="#7A5B79" wireframe />
          <Edges scale={1.0} threshold={15} color="#8F3B32" />
        </mesh>
        {/* Dish */}
        <mesh position={[0, 12, 0]} rotation={[Math.PI / 4, 0, 0]}>
          <sphereGeometry args={[1, 8, 8, 0, Math.PI * 2, 0, Math.PI / 3]} />
          <meshBasicMaterial color="#F5E6D3" side={THREE.DoubleSide} />
          <Edges scale={1.0} threshold={15} color="#ADD64D" />
        </mesh>
        {/* Antenna tip */}
        <mesh position={[0, 13, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 2, 8]} />
          <meshBasicMaterial color="#E863B4" />
        </mesh>
      </group>
    );
  }
}

export function City({ buildings, bridges, godzillas, poles }: { buildings: any[], bridges: any[], godzillas: any[], poles: any[] }) {
  return (
    <Canvas camera={{ position: [20, 20, 20], fov: 35 }}>
      <color attach="background" args={['#F5E6D3']} />
      
      <Grid 
        infiniteGrid 
        fadeDistance={80} 
        sectionColor="#3C1414" 
        cellColor="#3C1414" 
        position={[0, -0.01, 0]} 
      />

      <group>
        {buildings.map((b) => (
          <Building key={b.id} data={b} />
        ))}
        {bridges.map((b) => (
          <Bridge key={b.id} data={b} />
        ))}
        {godzillas?.map((g) => (
          <Godzilla key={g.id} data={g} />
        ))}
        {poles?.map((p) => (
          <Pole key={p.id} data={p} />
        ))}
      </group>

      <OrbitControls 
        autoRotate 
        autoRotateSpeed={0.3} 
        makeDefault 
        maxPolarAngle={Math.PI / 2 - 0.05} 
        minPolarAngle={Math.PI / 4}
      />
    </Canvas>
  );
}
