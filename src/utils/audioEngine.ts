/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Procedural audio engine for synthwave chiptunes and retro game sound effects using Web Audio API
export interface Track {
  id: number;
  name: string;
  genre: string;
  bpm: number;
  description: string;
  color: string; // Tailind class for neon glow
  scale: string; // e.g. "A Minor"
}

export const TRACKS: Track[] = [
  {
    id: 1,
    name: "Cyberpunk Pulse",
    genre: "Synthwave / Cyberpunk",
    bpm: 120,
    description: "A heavy, dark driving bassline coupled with retro lead melodies in A minor.",
    color: "from-cyan-500 to-blue-600 shadow-[0_0_15px_rgba(6,182,212,0.5)]",
    scale: "A Minor"
  },
  {
    id: 2,
    name: "Neon Dreams",
    genre: "Dreamwave / Chillsynth",
    bpm: 98,
    description: "A slower, lush soundscape featuring warm pad glides and a dreamy pentatonic lead.",
    color: "from-fuchsia-500 to-pink-600 shadow-[0_0_15px_rgba(217,70,239,0.5)]",
    scale: "C Major / A Minor Pentatonic"
  },
  {
    id: 3,
    name: "Hyperdrive Horizon",
    genre: "Chiptune / Outrun",
    bpm: 142,
    description: "High-octane, fast arpeggios and double-time driving bass in E minor.",
    color: "from-yellow-400 to-amber-500 shadow-[0_0_15px_rgba(234,179,8,0.5)]",
    scale: "E Minor"
  }
];

export class AudioEngine {
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Sequencer state
  private isPlaying: boolean = false;
  private currentTrack: Track = TRACKS[0];
  private nextNoteTime: number = 0;
  private currentStep: number = 0; // 0 to 63 (4 bars of 16 steps)
  private timerId: any = null;
  private lookAhead: number = 0.1; // seconds
  private scheduleInterval: number = 25; // milliseconds
  private volume: number = 0.5;
  private synthCutoff: number = 1000; // Lowpass filter cutoff frequency
  private delayAmount: number = 0.3; // Delay effect wet level

  // Sync callbacks to React UI
  private onStepCallback: ((step: number) => void) | null = null;

  constructor() {
    // Lazy initialised on first play
  }

  // Initialize Web Audio graph
  private initAudio() {
    if (this.audioCtx) return;

    // Use standard window.AudioContext
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    this.audioCtx = new AudioContextClass();

    this.masterGain = this.audioCtx.createGain();
    this.masterGain.gain.value = this.volume;

    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;

    // Set up delay/echo effect
    this.delayNode = this.audioCtx.createDelay(1.0);
    this.delayFeedback = this.audioCtx.createGain();
    
    // Connect Delay Graph
    // Synth output -> masterGain
    // Synth output -> delayNode -> delayFeedback -> delayNode (feedback loop)
    // delayNode -> masterGain
    this.delayNode.delayTime.value = 0.333; // ~180ms delay, feels rhythmic
    this.delayFeedback.gain.value = 0.35; // moderate feedback

    this.delayNode.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);

    // Connect everything to destination
    this.analyser.connect(this.audioCtx.destination);
    this.masterGain.connect(this.analyser);
    
    // Generate white noise for hi-hats/snare
    this.generateNoise();
  }

  // Generate a buffer of white noise
  private generateNoise() {
    if (!this.audioCtx) return;
    const bufferSize = this.audioCtx.sampleRate * 2; // 2 seconds
    this.noiseBuffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
    const output = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
  }

  // Set visual sync callback
  public setOnStep(callback: (step: number) => void) {
    this.onStepCallback = callback;
  }

  // Set volume (0 to 1)
  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setValueAtTime(this.volume, this.audioCtx.currentTime);
    }
  }

  // Get current volume
  public getVolume(): number {
    return this.volume;
  }

  // Set filter cutoff (200Hz to 8000Hz)
  public setSynthCutoff(cutoff: number) {
    this.synthCutoff = Math.max(200, Math.min(8000, cutoff));
  }

  // Get current filter cutoff
  public getSynthCutoff(): number {
    return this.synthCutoff;
  }

  // Set delay wet level (0 to 0.8)
  public setDelayAmount(amount: number) {
    this.delayAmount = Math.max(0, Math.min(0.8, amount));
    if (this.delayFeedback && this.audioCtx) {
      this.delayFeedback.gain.setValueAtTime(this.delayAmount, this.audioCtx.currentTime);
    }
  }

  // Get current delay amount
  public getDelayAmount(): number {
    return this.delayAmount;
  }

  // Get Analyser Node for drawing canvas visualizers
  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  // Start playback
  public play(track: Track = this.currentTrack) {
    this.initAudio();
    if (!this.audioCtx) return;

    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }

    if (this.isPlaying) {
      if (this.currentTrack.id === track.id) return;
      this.stop();
    }

    this.currentTrack = track;
    this.isPlaying = true;
    this.currentStep = 0;
    this.nextNoteTime = this.audioCtx.currentTime + 0.05;

    // Start looking ahead scheduler loop
    this.timerId = setInterval(() => this.scheduler(), this.scheduleInterval);
  }

  // Pause playback
  public pause() {
    this.isPlaying = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  // Stop playback completely and reset
  public stop() {
    this.pause();
    this.currentStep = 0;
  }

  // Get play status
  public isAudioPlaying(): boolean {
    return this.isPlaying;
  }

  // Get currently selected track
  public getActiveTrack(): Track {
    return this.currentTrack;
  }

  // Scheduler logic: schedule synth notes ahead of time to avoid jitter
  private scheduler() {
    if (!this.audioCtx) return;

    while (this.nextNoteTime < this.audioCtx.currentTime + this.lookAhead) {
      this.scheduleNote(this.currentStep, this.nextNoteTime);
      this.advanceNote();
    }
  }

  // Advance to the next 16th note step
  private advanceNote() {
    if (!this.audioCtx) return;
    
    // Seconds per beat
    const secondsPerBeat = 60.0 / this.currentTrack.bpm;
    // 16th note duration is 1/4th of a beat
    const noteDuration = 0.25 * secondsPerBeat;
    
    this.nextNoteTime += noteDuration;
    
    // Sync React UI on step trigger (runs asynchronously)
    const activeStep = this.currentStep;
    if (this.onStepCallback) {
      setTimeout(() => {
        if (this.isPlaying && this.onStepCallback) {
          this.onStepCallback(activeStep);
        }
      }, 0);
    }

    // Loop steps: 4 bars x 16 steps = 64 steps total
    this.currentStep = (this.currentStep + 1) % 64;
  }

  // Core sound generator logic based on track and step
  private scheduleNote(step: number, time: number) {
    if (!this.audioCtx || !this.masterGain || !this.delayNode) return;

    const trackId = this.currentTrack.id;
    const bar = Math.floor(step / 16);
    const stepInBar = step % 16;

    // --- 1. DRUM PATTERN ---
    // Kick drum on 0, 4, 8, 12 in every bar (standard four-on-the-floor)
    if (stepInBar === 0 || stepInBar === 4 || stepInBar === 8 || stepInBar === 12) {
      this.triggerKick(time);
    }

    // Hi-hats on off-beats: 2, 6, 10, 14
    if (stepInBar === 2 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14) {
      this.triggerHihat(time, 0.08); // soft hi-hat
    }

    // Snare / clap on 4 and 12 (layered with Kick, gives retro punch)
    if (stepInBar === 4 || stepInBar === 12) {
      this.triggerSnare(time);
    }

    // --- 2. BASSLINE SYNTH ---
    // Retrieve MIDI root note for the bar depending on track
    let bassMidi = 45; // default A2
    if (trackId === 1) {
      // Cyberpunk Pulse: Am (A, F, G, E)
      const roots = [45, 41, 43, 40]; // A2, F2, G2, E2
      bassMidi = roots[bar];
    } else if (trackId === 2) {
      // Neon Dreams: C - G - Am - F
      const roots = [36, 43, 45, 41]; // C2, G2, A2, F2
      bassMidi = roots[bar];
    } else if (trackId === 3) {
      // Hyperdrive Horizon: Em (E, C, D, B)
      const roots = [40, 36, 38, 35]; // E2, C2, D2, B1
      bassMidi = roots[bar];
    }

    // Cyberpunk Pulse bass style: heavy driving 8th notes (on even steps)
    const shouldPlayBass = 
      trackId === 1 ? (stepInBar % 2 === 0) : // 8th notes
      trackId === 2 ? (stepInBar % 4 === 0) : // slower warm pulses (quarter notes)
      (stepInBar % 2 === 0 || stepInBar % 3 === 0); // fast syncopated drive

    if (shouldPlayBass) {
      const bassFreq = this.midiToFreq(bassMidi);
      // Cyberpunk lead pulse uses octave variation in bass sometimes
      const octaveShift = (trackId === 1 && stepInBar % 4 === 2) ? 2 : 1; // occasional octaves
      this.triggerBass(bassFreq * octaveShift, time, trackId);
    }

    // --- 3. MELODY LEAD SYNTH ---
    let melodyMidi: number | null = null;

    if (trackId === 1) {
      // Cyberpunk Pulse: Catchy arpeggio / sequence in Am (pentatonic-ish)
      // Bar 1 (Am): A4 (69), C5 (72), E5 (76), D5 (74), C5 (72), A4 (69)
      const melody = [
        69, null, null, 72, null, null, 76, null,
        74, null, 72, null, 69, null, null, null, // Bar 1 (0-15)
        65, null, null, 69, null, null, 72, null,
        71, null, 69, null, 65, null, null, null, // Bar 2 (16-31)
        67, null, null, 71, null, null, 74, null,
        72, null, 71, null, 67, null, null, null, // Bar 3 (32-47)
        64, null, null, 67, null, null, 71, null,
        69, null, 67, null, 64, null, null, null  // Bar 4 (48-63)
      ];
      melodyMidi = melody[step];
    } else if (trackId === 2) {
      // Neon Dreams: Dreamy slow sweeps, longer notes
      // Bar 1: C5, E5, G5, C6 on quarters
      const melody = [
        72, null, null, null, 76, null, null, null, 79, null, null, null, 84, null, null, null, // C
        83, null, null, null, 79, null, null, null, 74, null, null, null, 67, null, null, null, // G
        81, null, null, null, 84, null, null, null, 88, null, null, null, 81, null, null, null, // Am
        77, null, null, null, 81, null, null, null, 84, null, null, null, 89, null, null, null  // F
      ];
      melodyMidi = melody[step];
    } else if (trackId === 3) {
      // Hyperdrive Horizon: Fast algorithmic arpeggios that shift based on current chords
      // Em chords: Em(E-G-B), C(C-E-G), D(D-F#-A), Bm(B-D-F#)
      const chordNotes = [
        [64, 67, 71, 76, 79, 83], // Em (E4, G4, B4, E5, G5, B5)
        [60, 64, 67, 72, 76, 79], // C (C4, E4, G4, C5, E5, G5)
        [62, 66, 69, 74, 78, 81], // D (D4, F#4, A4, D5, F#5, A5)
        [59, 62, 66, 71, 74, 78]  // Bm (B3, D4, F#4, B4, D5, F#5)
      ];
      
      const currentChord = chordNotes[bar];
      
      // Fast rolling 16th note chiptune arpeggio
      // e.g. step 0: root, step 1: 3rd, step 2: 5th, step 3: octave, etc.
      // We vary pattern every step to make a beautiful complex melody
      const arpIndex = (stepInBar) % currentChord.length;
      
      // Filter melody notes slightly to not play on absolutely every step unless high drive
      // Play a pattern of: Note, Note, Note, Silence, Note, Note, Silence, Note...
      const activeArpMask = [1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1];
      if (activeArpMask[stepInBar] === 1) {
        melodyMidi = currentChord[arpIndex];
      }
    }

    if (melodyMidi !== null && melodyMidi !== undefined) {
      const melodyFreq = this.midiToFreq(melodyMidi);
      this.triggerLead(melodyFreq, time, trackId);
    }
  }

  // --- INDIVIDUAL INSTRUMENT SYNTHESIZERS ---

  // 1. Kick Drum Synthesizer
  private triggerKick(time: number) {
    if (!this.audioCtx || !this.masterGain) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.connect(gain);
    gain.connect(this.masterGain);

    // Deep heavy triangle wave
    osc.type = "triangle";
    
    // Frequency sweep: drops fast from 150Hz to 20Hz
    osc.frequency.setValueAtTime(160, time);
    osc.frequency.exponentialRampToValueAtTime(30, time + 0.12);

    // Fast gain envelope
    gain.gain.setValueAtTime(1.2, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.14);

    osc.start(time);
    osc.stop(time + 0.15);
  }

  // 2. Hi-Hat / Cymbal Synth (Filtered white noise)
  private triggerHihat(time: number, vol: number = 0.1) {
    if (!this.audioCtx || !this.masterGain || !this.noiseBuffer) return;

    const source = this.audioCtx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = this.audioCtx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(8000, time); // Highpass to remove low thump

    const gain = this.audioCtx.createGain();

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    // Tight gain envelope for sharp 'tss' sound
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.005, time + 0.04);

    source.start(time);
    source.stop(time + 0.05);
  }

  // 3. Snare Drum Synth (Noise burst combined with middle frequency sweep)
  private triggerSnare(time: number) {
    if (!this.audioCtx || !this.masterGain || !this.noiseBuffer) return;

    // A snare is made of a quick metal thump + noise rattle
    const osc = this.audioCtx.createOscillator();
    const oscGain = this.audioCtx.createGain();
    
    osc.type = "triangle";
    osc.frequency.setValueAtTime(180, time);
    osc.frequency.exponentialRampToValueAtTime(80, time + 0.08);

    oscGain.gain.setValueAtTime(0.3, time);
    oscGain.gain.exponentialRampToValueAtTime(0.01, time + 0.08);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);

    // Noise component
    const noiseSource = this.audioCtx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.audioCtx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.setValueAtTime(1200, time);
    noiseFilter.Q.setValueAtTime(2.0, time);

    const noiseGain = this.audioCtx.createGain();
    noiseGain.gain.setValueAtTime(0.35, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, time + 0.16);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + 0.09);
    
    noiseSource.start(time);
    noiseSource.stop(time + 0.18);
  }

  // 4. Bass Synthesizer Node
  private triggerBass(freq: number, time: number, trackId: number) {
    if (!this.audioCtx || !this.masterGain) return;

    const osc = this.audioCtx.createOscillator();
    const filter = this.audioCtx.createBiquadFilter();
    const gain = this.audioCtx.createGain();

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    // Cyberpunk Pulse uses aggressive sawtooth; Chillwave uses warm triangle
    if (trackId === 1) {
      osc.type = "sawtooth";
      // Aggressive synth bass filter envelope
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(this.synthCutoff * 1.5, time);
      filter.frequency.exponentialRampToValueAtTime(this.synthCutoff * 0.4, time + 0.14);
      
      gain.gain.setValueAtTime(0.55, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.18);
    } else if (trackId === 2) {
      // Warm, smooth triangle bass
      osc.type = "triangle";
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(500, time);
      
      gain.gain.setValueAtTime(0.7, time);
      gain.gain.linearRampToValueAtTime(0.01, time + 0.35); // longer warm decay
    } else {
      // Fast retro square bass
      osc.type = "square";
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(this.synthCutoff, time);
      filter.frequency.exponentialRampToValueAtTime(this.synthCutoff * 0.3, time + 0.1);
      
      gain.gain.setValueAtTime(0.4, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.12);
    }

    osc.frequency.setValueAtTime(freq, time);

    osc.start(time);
    osc.stop(time + 0.4);
  }

  // 5. Melody Lead Synthesizer Node
  private triggerLead(freq: number, time: number, trackId: number) {
    if (!this.audioCtx || !this.masterGain || !this.delayNode) return;

    const osc1 = this.audioCtx.createOscillator();
    const osc2 = this.audioCtx.createOscillator(); // detuned second oscillator for chorus richness!
    const gain = this.audioCtx.createGain();
    const filter = this.audioCtx.createBiquadFilter();

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    
    // Connect lead synthesizer also to Echo Delay
    gain.connect(this.masterGain);
    gain.connect(this.delayNode);

    // Synth configurations
    if (trackId === 1) {
      // Cyberpunk lead: punchy, slightly distorted sawtooths
      osc1.type = "sawtooth";
      osc2.type = "sawtooth";
      osc2.detune.setValueAtTime(14, time); // 14 cents detuned for retro chorus

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(this.synthCutoff * 2, time);
      filter.frequency.exponentialRampToValueAtTime(this.synthCutoff * 1.1, time + 0.2);

      gain.gain.setValueAtTime(0.18, time);
      gain.gain.exponentialRampToValueAtTime(0.005, time + 0.25);
    } else if (trackId === 2) {
      // Neon Dreams: ultra smooth soft sine-triangle glide
      osc1.type = "sine";
      osc2.type = "triangle";
      osc2.detune.setValueAtTime(8, time);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1500, time);

      gain.gain.setValueAtTime(0.24, time);
      gain.gain.linearRampToValueAtTime(0.005, time + 0.6); // slow long tail
    } else {
      // Hyperdrive Horizon: Fast classic arcade square wave
      osc1.type = "square";
      osc2.type = "square";
      osc2.detune.setValueAtTime(18, time);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(3000, time);

      gain.gain.setValueAtTime(0.14, time);
      gain.gain.exponentialRampToValueAtTime(0.005, time + 0.12); // quick tight notes
    }

    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);

    // Add gentle vibrato for retro analog realism
    const lfo = this.audioCtx.createOscillator();
    const lfoGain = this.audioCtx.createGain();
    lfo.frequency.value = 6.0; // 6Hz vibrato
    lfoGain.gain.value = 5.0; // +/- 5 cents pitch wobble
    
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.detune);
    lfoGain.connect(osc2.detune);
    
    lfo.start(time);
    osc1.start(time);
    osc2.start(time);

    const stopTime = trackId === 2 ? time + 0.65 : time + 0.3;
    lfo.stop(stopTime);
    osc1.stop(stopTime);
    osc2.stop(stopTime);
  }

  // Utility MIDI note to frequency converter
  private midiToFreq(midi: number): number {
    return 440.0 * Math.pow(2.0, (midi - 69) / 12.0);
  }


  // --- RETRO ARCADE GAME SOUND EFFECTS (ONE-SHOTS) ---

  // 1. Eat Food Sound: ascending quick synth coin pickup
  public playEatSound() {
    this.initAudio();
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;

    const time = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = "triangle";
    osc.connect(gain);
    gain.connect(this.masterGain || this.audioCtx.destination);

    // Upward chiptune arpeggio (C5 to G5 to C6)
    osc.frequency.setValueAtTime(523.25, time); // C5
    osc.frequency.setValueAtTime(783.99, time + 0.05, ); // G5
    osc.frequency.setValueAtTime(1046.50, time + 0.10); // C6

    gain.gain.setValueAtTime(0.35, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.25);

    osc.start(time);
    osc.stop(time + 0.28);
  }

  // 2. Turn Direction Sound: very low crisp tick
  public playTurnSound() {
    this.initAudio();
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;

    const time = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = "triangle";
    osc.connect(gain);
    gain.connect(this.masterGain || this.audioCtx.destination);

    osc.frequency.setValueAtTime(180, time);
    osc.frequency.exponentialRampToValueAtTime(60, time + 0.04);

    gain.gain.setValueAtTime(0.18, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.04);

    osc.start(time);
    osc.stop(time + 0.05);
  }

  // 3. Crash Game Over Sound: descending static heavy crash
  public playCrashSound() {
    this.initAudio();
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;

    const time = this.audioCtx.currentTime;
    
    // Low frequency rumbling oscillator
    const osc = this.audioCtx.createOscillator();
    const oscGain = this.audioCtx.createGain();
    
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.linearRampToValueAtTime(40, time + 0.45);

    oscGain.gain.setValueAtTime(0.4, time);
    oscGain.gain.exponentialRampToValueAtTime(0.01, time + 0.45);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain || this.audioCtx.destination);

    // Noise explosion
    if (this.noiseBuffer) {
      const noise = this.audioCtx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(600, time);
      filter.frequency.exponentialRampToValueAtTime(100, time + 0.5);

      const noiseGain = this.audioCtx.createGain();
      noiseGain.gain.setValueAtTime(0.5, time);
      noiseGain.gain.exponentialRampToValueAtTime(0.01, time + 0.55);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.masterGain || this.audioCtx.destination);

      noise.start(time);
      noise.stop(time + 0.6);
    }

    osc.start(time);
    osc.stop(time + 0.5);
  }
}

// Export a singleton instance so music playback matches between components
export const audioEngine = new AudioEngine();
