import { useState, useEffect, useRef } from 'react';
import * as Tone from 'tone';
import { City } from './components/City';
import { Play, Keyboard } from 'lucide-react';

interface NoteData {
  note: number;
  velocity: number;
}

interface GodzillaData {
  id: string;
  x: number;
  z: number;
  angle: number;
}

interface BuildingData {
  id: string;
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  shapeVertices: number;
  color: string;
  notes: NoteData[];
}

interface BridgeData {
  id: string;
  start: { x: number, y: number, z: number };
  end: { x: number, y: number, z: number };
}

interface PortalData {
  id: string;
  x: number;
  z: number;
  angle: number;
}

interface PoleData {
  id: string;
  x: number;
  z: number;
  type: 'telephone' | 'tower';
}

function distToSegment(p: {x: number, z: number}, v: {x: number, z: number}, w: {x: number, z: number}) {
  const l2 = (w.x - v.x)**2 + (w.z - v.z)**2;
  if (l2 === 0) return Math.hypot(p.x - v.x, p.z - v.z);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.z - v.z) * (w.z - v.z)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (v.x + t * (w.x - v.x)), p.z - (v.z + t * (w.z - v.z)));
}

const CHORDS = [
  // Diatonic (6)
  { name: 'C Maj', notes: [60, 64, 67] },
  { name: 'D Min', notes: [62, 65, 69] },
  { name: 'E Min', notes: [64, 67, 71] },
  { name: 'F Maj', notes: [65, 69, 72] },
  { name: 'G Maj', notes: [67, 71, 74] },
  { name: 'A Min', notes: [69, 72, 76] },
  // 7th Chords (4)
  { name: 'C Maj7', notes: [60, 64, 67, 71] },
  { name: 'D Min7', notes: [62, 65, 69, 72] },
  { name: 'G 7', notes: [67, 71, 74, 77] },
  { name: 'A Min7', notes: [69, 72, 76, 79] },
  // Sus Chords (4)
  { name: 'C sus2', notes: [60, 62, 67] },
  { name: 'C sus4', notes: [60, 65, 67] },
  { name: 'F sus2', notes: [65, 67, 72] },
  { name: 'G sus4', notes: [67, 72, 74] },
  // Diminished Chords (3)
  { name: 'B Dim', notes: [71, 74, 77] },
  { name: 'D Dim', notes: [62, 65, 68] },
  { name: 'F# Dim', notes: [66, 69, 72] },
];

export default function App() {
  const [started, setStarted] = useState(false);
  const [midiEnabled, setMidiEnabled] = useState(false);
  const [currentNotes, setCurrentNotes] = useState<NoteData[]>([]);
  const [buildings, setBuildings] = useState<BuildingData[]>([]);
  const [bridges, setBridges] = useState<BridgeData[]>([]);
  const [godzillas, setGodzillas] = useState<GodzillaData[]>([]);
  const [poles, setPoles] = useState<PoleData[]>([]);
  
  const synthRef = useRef<Tone.PolySynth | null>(null);
  const buildingCountRef = useRef(0);
  const pendingNotesRef = useRef<NoteData[]>([]);
  const chordTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const initAudio = async () => {
    await Tone.start();
    synthRef.current = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'fmsquare', modulationType: 'sawtooth', modulationIndex: 3, harmonicity: 3.4 },
      envelope: { attack: 0.01, decay: 0.1, sustain: 0.2, release: 1.2 }
    }).toDestination();
    
    const reverb = new Tone.Reverb(2.5).toDestination();
    synthRef.current.connect(reverb);
    
    setStarted(true);
    initMidi();
  };

  const initMidi = () => {
    if (navigator.requestMIDIAccess) {
      navigator.requestMIDIAccess().then(
        (midiAccess) => {
          setMidiEnabled(true);
          for (const input of midiAccess.inputs.values()) {
            input.onmidimessage = getMIDIMessage;
          }
        },
        () => {
          console.warn("MIDI access denied or not supported.");
        }
      );
    }
  };

  const getMIDIMessage = (message: any) => {
    const command = message.data[0];
    const note = message.data[1];
    const velocity = message.data.length > 2 ? message.data[2] : 0;

    if (command === 144 && velocity > 0) {
      handleNoteOn(note, velocity);
    }
  };

  const handleNoteOn = (note: number, velocity: number) => {
    if (synthRef.current) {
      const freq = Tone.Frequency(note, "midi").toNote();
      synthRef.current.triggerAttackRelease(freq, "8n");
    }

    // Add to pending notes
    pendingNotesRef.current.push({ note, velocity });
    setCurrentNotes([...pendingNotesRef.current]);

    // Clear existing timeout
    if (chordTimeoutRef.current) {
      clearTimeout(chordTimeoutRef.current);
    }

    // Set a small window to collect all notes in a chord
    chordTimeoutRef.current = setTimeout(() => {
      if (pendingNotesRef.current.length >= 3) {
        createStructure([...pendingNotesRef.current]);
      }
      pendingNotesRef.current = [];
      setCurrentNotes([]);
      chordTimeoutRef.current = null;
    }, 150);
  };

  const createStructure = (notes: NoteData[]) => {
    const sortedNotes = [...notes].sort((a, b) => a.note - b.note);
    
    // Detect chord types using pitch classes (inversion independent)
    const pcs = new Set(sortedNotes.map(n => n.note % 12));
    const root = sortedNotes[0].note % 12;
    
    // Helper to check for intervals relative to any note in the set
    const hasInterval = (semitones: number) => {
      for (const pc of pcs) {
        if (pcs.has((pc + semitones) % 12)) return true;
      }
      return false;
    };

    // Improved detection
    const isSus = (hasInterval(2) || hasInterval(10)) && (hasInterval(5) || hasInterval(7));
    const isDim = hasInterval(3) && hasInterval(6) && hasInterval(9); // Full diminished or half
    
    // 7th chords
    const hasMajor3rd = hasInterval(4);
    const hasMinor3rd = hasInterval(3);
    const hasPerfect5th = hasInterval(7);
    const hasMajor7th = hasInterval(11);
    const hasMinor7th = hasInterval(10);

    const isMaj7 = hasMajor3rd && hasMajor7th;
    const isMin7 = hasMinor3rd && hasMinor7th;
    const isDom7 = hasMajor3rd && hasMinor7th;

    // If it's a 7th chord, create a pole or tower
    if (isMaj7 || isMin7 || isDom7) {
      const count = buildingCountRef.current;
      buildingCountRef.current += 1;
      
      const radius = Math.sqrt(count) * 6.0;
      const angle = count * 2.39996;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      const newPole: PoleData = {
        id: Date.now().toString() + Math.random().toString(),
        x,
        z,
        type: isMaj7 ? 'tower' : 'telephone'
      };
      setPoles(prev => [...prev, newPole]);
      return;
    }

    // If it's a sus chord, try to create a bridge
    if (isSus) {
      let bridgeCreated = false;
      if (buildings.length >= 2) {
        let bestPair = null;
        let minDistance = Infinity;

        for (let i = 0; i < buildings.length; i++) {
          for (let j = i + 1; j < buildings.length; j++) {
            const b1 = buildings[i];
            const b2 = buildings[j];
            
            // Check if bridge already exists
            const exists = bridges.some(b => 
              (b.start.x === b1.x && b.start.z === b1.z && b.end.x === b2.x && b.end.z === b2.z) ||
              (b.start.x === b2.x && b.start.z === b2.z && b.end.x === b1.x && b.end.z === b1.z)
            );
            if (exists) continue;

            // Check intersection with other buildings
            let intersects = false;
            for (let k = 0; k < buildings.length; k++) {
              if (k === i || k === j) continue;
              const b3 = buildings[k];
              const dist = distToSegment({x: b3.x, z: b3.z}, {x: b1.x, z: b1.z}, {x: b2.x, z: b2.z});
              const radius = Math.max(b3.width, b3.depth) * 1.5; 
              if (dist < radius) {
                intersects = true;
                break;
              }
            }

            if (!intersects) {
              const dist = Math.hypot(b1.x - b2.x, b1.z - b2.z);
              if (dist < minDistance) {
                minDistance = dist;
                bestPair = [b1, b2];
              }
            }
          }
        }

        if (bestPair) {
          const [b1, b2] = bestPair;
          const newBridge: BridgeData = {
            id: Date.now().toString() + Math.random().toString(),
            start: { x: b1.x, y: b1.height / 2, z: b1.z },
            end: { x: b2.x, y: b2.height / 2, z: b2.z }
          };
          setBridges(prev => [...prev, newBridge]);
          bridgeCreated = true;
        }
      }
      
      // If no bridge was created, create a special building instead of doing nothing
      if (!bridgeCreated) {
        createBuilding(sortedNotes, '#E863B4'); // Blossom Pink for Sus chords
      }
      return;
    }

    // If it's a diminished chord, create a godzilla
    if (isDim) {
      const count = buildingCountRef.current;
      buildingCountRef.current += 1;
      
      const radius = Math.sqrt(count) * 6.0;
      const angle = count * 2.39996;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      const newGodzilla: GodzillaData = {
        id: Date.now().toString() + Math.random().toString(),
        x,
        z,
        angle: angle + Math.PI / 2
      };
      setGodzillas(prev => [...prev, newGodzilla]);
      return;
    }

    // Otherwise, create a building
    createBuilding(sortedNotes);
  };

  const createBuilding = (sortedNotes: NoteData[], forceColor?: string) => {
    const count = buildingCountRef.current;
    buildingCountRef.current += 1;
    
    // Increase the gap between buildings (changed multiplier from 2.5 to 6.0)
    const radius = Math.sqrt(count) * 6.0;
    const angle = count * 2.39996;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    const spread = sortedNotes[sortedNotes.length - 1].note - sortedNotes[0].note;
    
    // Randomize dimensions (3 to 25 height)
    const widthMultiplier = 0.5 + Math.random() * 1.5;
    const depthMultiplier = 0.5 + Math.random() * 1.5;

    // Height between 3 and 25
    const height = 3 + (Math.random() * 22);
    const width = (1.0 + (sortedNotes[1].velocity / 127) * 0.5) * widthMultiplier;
    const depth = width * depthMultiplier;

    // Randomize vertices (3=triangle, 4=square, 6=hexagon, 8=octagon)
    const shapeVertices = [3, 4, 6, 8][Math.floor(Math.random() * 4)];

    const buildingColors = [
      '#ADD64D', // Electric Jade
      '#B9BCC4', // Cool gray
      '#7B7F8E', // Slate gray
      '#D5CFE3', // Lavender gray
      '#2F4DFF'  // Electric blue
    ];
    const color = forceColor || buildingColors[Math.floor(Math.random() * buildingColors.length)];

    const newBuilding: BuildingData = {
      id: Date.now().toString() + Math.random().toString(),
      x,
      z,
      width,
      height,
      depth,
      shapeVertices,
      color,
      notes: sortedNotes
    };

    setBuildings(prev => [...prev, newBuilding]);
  };

  const playChord = (notes: number[]) => {
    notes.forEach((note, i) => {
      setTimeout(() => {
        handleNoteOn(note, 80 + Math.random() * 40);
      }, i * 40);
    });
  };

  return (
    <div className="w-full h-screen bg-[#F5E6D3] text-[#7A5B79] overflow-hidden relative font-mono">
      {!started ? (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#F5E6D3]/90 backdrop-blur-sm">
          <h1 className="text-5xl font-bold mb-6 tracking-tighter text-[#7A5B79] border-2 border-[#7A5B79] p-4 shadow-[8px_8px_0px_0px_#7A5B79]">
            MIDI ARCHITECT
          </h1>
          <p className="max-w-md text-center text-[#7A5B79]/80 mb-8 font-medium">
            Retro-futuristic generative city builder. Play diatonic chords to build structures. 
            Play <span className="font-bold text-[#ADD64D]">SUS chords</span> to generate bridges. 
            Play <span className="font-bold text-[#E863B4]">DIM chords</span> to generate GODZILLA.
            Play <span className="font-bold text-[#8F3B32]">7TH chords</span> to generate towers.
          </p>
          <button 
            onClick={initAudio}
            className="flex items-center gap-2 px-8 py-4 bg-[#F5E6D3] border-2 border-[#7A5B79] text-[#7A5B79] font-bold hover:bg-[#7A5B79] hover:text-[#F5E6D3] transition-colors uppercase tracking-widest text-sm shadow-[4px_4px_0px_0px_#7A5B79] hover:shadow-none hover:translate-x-[4px] hover:translate-y-[4px]"
          >
            <Play size={16} />
            Initialize System
          </button>
        </div>
      ) : (
        <>
          <div className="absolute top-0 left-0 w-full p-6 z-10 flex justify-between items-start pointer-events-none">
            <div>
              <h1 className="text-2xl font-bold tracking-tighter mb-2 text-[#7A5B79] bg-[#F5E6D3]/80 inline-block px-2 border border-[#7A5B79]">MIDI ARCHITECT</h1>
              <div className="flex items-center gap-2 text-xs text-[#7A5B79] font-bold bg-[#F5E6D3]/80 inline-flex px-2 py-1 border border-[#7A5B79] mt-1">
                <div className={`w-2 h-2 rounded-full ${midiEnabled ? 'bg-[#E863B4]' : 'bg-[#E863B4]'} border border-[#7A5B79]`} />
                {midiEnabled ? 'MIDI CONNECTED' : 'WAITING FOR MIDI...'}
              </div>
            </div>
            
            <div className="text-right bg-[#F5E6D3]/80 p-2 border border-[#7A5B79]">
              <div className="text-xs text-[#7A5B79] font-bold mb-1 tracking-widest">STRUCTURES</div>
              <div className="text-3xl font-bold text-[#7A5B79]">{buildings.length + bridges.length + godzillas.length + poles.length}</div>
            </div>
          </div>

          <div className="absolute bottom-0 left-0 p-6 z-10 flex flex-col gap-4 pointer-events-none">
            <div className="text-xs text-[#7A5B79] font-bold tracking-widest bg-[#F5E6D3]/80 inline-block px-2 border border-[#7A5B79]">BUFFER</div>
            <div className="flex gap-2">
              {currentNotes.map((n, i) => (
                <div key={i} className="w-12 h-12 border-2 border-[#7A5B79] flex items-center justify-center bg-[#F5E6D3] text-[#7A5B79] font-bold shadow-[2px_2px_0px_0px_#7A5B79]">
                  {Tone.Frequency(n.note, "midi").toNote()}
                </div>
              ))}
              {Array.from({ length: Math.max(0, 3 - currentNotes.length) }).map((_, i) => (
                <div key={`empty-${i}`} className="w-12 h-12 border-2 border-[#7A5B79]/30 flex items-center justify-center bg-[#F5E6D3]/50 text-[#7A5B79]/40">
                  -
                </div>
              ))}
            </div>
          </div>

          <div className="absolute bottom-0 right-0 p-6 z-10 flex flex-col items-end gap-2 pointer-events-none">
            <div className="text-xs text-[#7A5B79] font-bold tracking-widest mb-2 flex items-center gap-2 bg-[#F5E6D3]/80 px-2 py-1 border border-[#7A5B79]">
              <Keyboard size={14} /> CHORD SELECTOR
            </div>
            <div className="flex flex-wrap justify-end gap-2 pointer-events-auto max-w-md">
              {CHORDS.map((chord) => {
                const isSus = chord.name.includes('sus');
                const isDim = chord.name.includes('Dim');
                const is7th = chord.name.includes('7');
                let bgColor = 'bg-[#F5E6D3] text-[#7A5B79] hover:bg-[#ADD64D] hover:text-[#F5E6D3]';
                if (isSus) bgColor = 'bg-[#E863B4] text-[#F5E6D3]';
                if (isDim) bgColor = 'bg-[#E863B4] text-[#7A5B79]';
                if (is7th) bgColor = 'bg-[#8F3B32] text-[#F5E6D3]';

                return (
                  <button
                    key={chord.name}
                    onClick={() => playChord(chord.notes)}
                    className={`px-3 py-2 text-xs font-bold border-2 border-[#7A5B79] transition-all shadow-[2px_2px_0px_0px_#7A5B79] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] ${bgColor}`}
                  >
                    {chord.name}
                  </button>
                );
              })}
            </div>
          </div>

          <City buildings={buildings} bridges={bridges} godzillas={godzillas} poles={poles} />
        </>
      )}
    </div>
  );
}
