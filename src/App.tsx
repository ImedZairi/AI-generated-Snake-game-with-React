/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from "react";
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  VolumeX,
  Sliders,
  Music,
  Gamepad2,
  Trophy,
  Zap,
  RotateCcw,
  Sparkles,
  Volume1,
  Activity,
  Cpu,
  Tv,
  X,
  Terminal,
  ShieldAlert,
  SlidersHorizontal,
  RefreshCw
} from "lucide-react";
import { audioEngine, TRACKS, Track } from "./utils/audioEngine";

// Snake Game Constants
const GRID_SIZE = 20;

type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT";
type GameState = "IDLE" | "PLAYING" | "PAUSED" | "GAME_OVER";

interface Point {
  x: number;
  y: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  size: number;
  decay: number;
}

interface TerminalLog {
  timestamp: string;
  message: string;
  type: "INFO" | "SUCCESS" | "WARNING" | "CRITICAL";
}

export default function App() {
  // --- MUSIC STATE ---
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeTrack, setActiveTrack] = useState<Track>(TRACKS[0]);
  const [volume, setVolume] = useState(0.4);
  const [cutoff, setCutoff] = useState(1400);
  const [echo, setEcho] = useState(0.35);
  const [activeStep, setActiveStep] = useState(0);
  const [hasInteracted, setHasInteracted] = useState(false);

  // --- SNAKE GAME STATE ---
  const [snake, setSnake] = useState<Point[]>([
    { x: 10, y: 10 },
    { x: 10, y: 11 },
    { x: 10, y: 12 },
  ]);
  const [direction, setDirection] = useState<Direction>("UP");
  const [food, setFood] = useState<Point>({ x: 5, y: 5 });
  const [gameState, setGameState] = useState<GameState>("IDLE");
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [difficulty, setDifficulty] = useState<"EASY" | "MEDIUM" | "HARD">("MEDIUM");
  const [isBezelFlashing, setIsBezelFlashing] = useState(false);
  
  // --- RETRO GLITCH & MACHINE STATE ---
  const [screenTearActive, setScreenTearActive] = useState(false);
  const [terminalLogs, setTerminalLogs] = useState<TerminalLog[]>([
    { timestamp: "00:01:04", message: "MAIN_FRAME_SEQUENCE_INITIALIZED", type: "INFO" },
    { timestamp: "00:01:05", message: "AUDIO_EMISSION_CORES_CONNECTED", type: "SUCCESS" },
    { timestamp: "00:01:06", message: "GRID_MATRIX_A_OFFLINE_STANDBY", type: "WARNING" },
  ]);

  // Refs
  const visualizerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const snakeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const directionRef = useRef<Direction>("UP");
  const lastProcessedDirectionRef = useRef<Direction>("UP");
  const particlesRef = useRef<Particle[]>([]);
  const logsEndRef = useRef<HTMLDivElement | null>(null);

  // Sound speed maps
  const getSpeedMs = () => {
    switch (difficulty) {
      case "EASY":
        return 130;
      case "MEDIUM":
        return 90;
      case "HARD":
        return 60;
    }
  };

  // Helper to push machine logs
  const pushLog = (message: string, type: "INFO" | "SUCCESS" | "WARNING" | "CRITICAL" = "INFO") => {
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`;
    setTerminalLogs((prev) => [...prev, { timestamp: timeStr, message, type }].slice(-16)); // Keep last 16
  };

  // --- 1. INITIALIZE & LIFECYCLE ---
  useEffect(() => {
    // Load high score
    const saved = localStorage.getItem("synth_snake_high_score");
    if (saved) {
      setHighScore(parseInt(saved, 10));
    }

    // Set up step sequencer sync with Audio Engine
    audioEngine.setOnStep((step) => {
      setActiveStep(step);
    });

    // Sync volume/synth params
    audioEngine.setVolume(volume);
    audioEngine.setSynthCutoff(cutoff);
    audioEngine.setDelayAmount(echo);

    pushLog("SYSTEM_DECK_STABLE: FREQ_RACK_BOOT_SUCCESS", "SUCCESS");

    return () => {
      audioEngine.stop();
    };
  }, []);

  // Scroll logs to bottom
  useEffect(() => {
    if (logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [terminalLogs]);

  // Sync keys for Snake Game
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key;

      // Handle space bar for pause / start
      if (key === " ") {
        e.preventDefault();
        handleSpacebar();
        return;
      }

      if (gameState !== "PLAYING") return;

      let newDirection: Direction | null = null;
      switch (key) {
        case "ArrowUp":
        case "w":
        case "W":
          newDirection = "UP";
          break;
        case "ArrowDown":
        case "s":
        case "S":
          newDirection = "DOWN";
          break;
        case "ArrowLeft":
        case "a":
        case "A":
          newDirection = "LEFT";
          break;
        case "ArrowRight":
        case "d":
        case "D":
          newDirection = "RIGHT";
          break;
      }

      if (newDirection) {
        e.preventDefault();
        changeDirection(newDirection);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [gameState, direction]);

  const changeDirection = (newDir: Direction) => {
    const opp: Record<Direction, Direction> = {
      UP: "DOWN",
      DOWN: "UP",
      LEFT: "RIGHT",
      RIGHT: "LEFT",
    };

    // Prevent immediate reverse turns
    if (opp[newDir] !== lastProcessedDirectionRef.current) {
      directionRef.current = newDir;
      setDirection(newDir);
      audioEngine.playTurnSound();
      pushLog(`VECTOR_SHIFT: DIRECTION_MAP -> ${newDir}`, "INFO");
    }
  };

  const handleSpacebar = () => {
    if (!hasInteracted) {
      setHasInteracted(true);
    }
    
    if (gameState === "IDLE" || gameState === "GAME_OVER") {
      resetGame();
    } else if (gameState === "PLAYING") {
      setGameState("PAUSED");
      pushLog("ALGORITHM_INTERRUPT: COROUTINE_SUSPENDED", "WARNING");
    } else if (gameState === "PAUSED") {
      setGameState("PLAYING");
      pushLog("ALGORITHM_RESUMED: FEED_SYNCED", "SUCCESS");
    }
  };

  // --- 2. SNAKE GAME LOOP TICK ---
  useEffect(() => {
    if (gameState !== "PLAYING") return;

    const moveInterval = setInterval(() => {
      moveSnake();
    }, getSpeedMs());

    return () => clearInterval(moveInterval);
  }, [gameState, snake, direction, difficulty]);

  const moveSnake = () => {
    lastProcessedDirectionRef.current = directionRef.current;
    const head = { ...snake[0] };

    // Move head
    switch (directionRef.current) {
      case "UP":
        head.y -= 1;
        break;
      case "DOWN":
        head.y += 1;
        break;
      case "LEFT":
        head.x -= 1;
        break;
      case "RIGHT":
        head.x += 1;
        break;
    }

    // Wall or self collision
    const hitWall =
      head.x < 0 || head.x >= GRID_SIZE || head.y < 0 || head.y >= GRID_SIZE;

    const hitSelf = snake.some((segment) => segment.x === head.x && segment.y === head.y);

    if (hitWall || hitSelf) {
      handleGameOver();
      return;
    }

    const newSnake = [head, ...snake];

    // Check if snake ate food
    if (head.x === food.x && head.y === food.y) {
      audioEngine.playEatSound();
      
      const points = difficulty === "HARD" ? 15 : difficulty === "MEDIUM" ? 10 : 5;
      const newScore = score + points;
      setScore(newScore);
      setIsBezelFlashing(true);
      setTimeout(() => setIsBezelFlashing(false), 120);

      // Trigger screen tear artifact on food ingestion
      setScreenTearActive(true);
      setTimeout(() => setScreenTearActive(false), 90);

      pushLog(`CORE_ABSORPTION: SECTOR[${food.x}, ${food.y}] +${points}pts`, "SUCCESS");

      // Trigger food eat explosion particles
      spawnParticles(food.x, food.y, activeTrack.id);

      // Respawn food
      spawnFood(newSnake);
    } else {
      newSnake.pop();
    }

    setSnake(newSnake);
  };

  const spawnFood = (currentSnake: Point[]) => {
    let newFood: Point;
    let attempts = 0;
    do {
      newFood = {
        x: Math.floor(Math.random() * GRID_SIZE),
        y: Math.floor(Math.random() * GRID_SIZE),
      };
      attempts++;
    } while (
      (currentSnake.some((segment) => segment.x === newFood.x && segment.y === newFood.y) ||
        (newFood.x === food.x && newFood.y === food.y)) &&
      attempts < 100
    );

    setFood(newFood);
  };

  const handleGameOver = () => {
    audioEngine.playCrashSound();
    setGameState("GAME_OVER");
    setScreenTearActive(true);
    setTimeout(() => setScreenTearActive(false), 800);

    pushLog(`CRITICAL_FAULT: HARD_COLLISION_DETECTED`, "CRITICAL");
    pushLog(`DATA_RECOVERY: GAME_OVER | ACCUMULATED_SCORE: ${score}`, "WARNING");

    if (score > highScore) {
      setHighScore(score);
      localStorage.setItem("synth_snake_high_score", score.toString());
      pushLog(`CORE_RECORD_UPDATED: NEW_PEAK_STABLE -> ${score}`, "SUCCESS");
    }
  };

  const resetGame = () => {
    setSnake([
      { x: 10, y: 10 },
      { x: 10, y: 11 },
      { x: 10, y: 12 },
    ]);
    directionRef.current = "UP";
    setDirection("UP");
    lastProcessedDirectionRef.current = "UP";
    setScore(0);
    spawnFood([{ x: 10, y: 10 }, { x: 10, y: 11 }, { x: 10, y: 12 }]);
    setGameState("PLAYING");
    pushLog("GRID_RESET: EXECUTING_NEURAL_SNAKE", "SUCCESS");
  };

  // --- 3. RENDERING ANIMATIONS LOOP (VISUALIZER & SNAKE CANVAS) ---
  useEffect(() => {
    let animationId: number;

    const renderLoop = () => {
      drawVisualizer();
      drawSnakeGameBoard();
      animationId = requestAnimationFrame(renderLoop);
    };

    renderLoop();
    return () => cancelAnimationFrame(animationId);
  }, [snake, food, gameState, score, difficulty, activeTrack, activeStep, isPlaying]);

  // Visualizer canvas: high-contrast symmetric spectra
  const drawVisualizer = () => {
    const canvas = visualizerCanvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Deep black empty digital void
    ctx.fillStyle = "#030008";
    ctx.fillRect(0, 0, width, height);

    // Grid lines for techno matrix
    ctx.strokeStyle = "rgba(0, 255, 255, 0.05)";
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 15) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 15) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const analyser = audioEngine.getAnalyser();

    if (analyser && isPlaying) {
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      analyser.getByteFrequencyData(dataArray);

      // Raw high-contrast Cyan vs Magenta Spectrum
      const barWidth = (width / (bufferLength / 2)) * 1.5;
      let barHeight;
      let x = 0;

      for (let i = 0; i < bufferLength / 2; i++) {
        barHeight = (dataArray[i] / 255) * (height * 0.9);

        // Gradient shifting from cyan to magenta
        const gradient = ctx.createLinearGradient(0, height, 0, height - barHeight);
        gradient.addColorStop(0, "rgba(255, 0, 255, 0.1)");
        gradient.addColorStop(0.5, "#ff00ff"); // Magenta
        gradient.addColorStop(1, "#00ffff"); // Cyan

        ctx.fillStyle = gradient;
        
        // Symmetrical mirrored equalizer
        ctx.fillRect(x, height - barHeight, barWidth - 1, barHeight);
        ctx.fillRect(width - x - barWidth, height - barHeight, barWidth - 1, barHeight);

        x += barWidth;
      }
    } else {
      // Static digital oscilloscope pulse when stopped
      ctx.beginPath();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ff00ff"; // Pure magenta
      ctx.shadowBlur = 8;
      ctx.shadowColor = "#ff00ff";

      const time = Date.now() * 0.005;
      ctx.moveTo(0, height / 2);
      for (let x = 0; x < width; x++) {
        const y = Math.sin(x * 0.05 + time) * 12 * Math.sin(x * 0.008) + height / 2;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  };

  // High-contrast, sharp arcade pixels for snake game board
  const drawSnakeGameBoard = () => {
    const canvas = snakeCanvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const cellSize = width / GRID_SIZE;

    // Pitch black CRT void
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);

    // Strict pixel matrix gridlines
    ctx.strokeStyle = "rgba(255, 0, 255, 0.04)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= GRID_SIZE; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cellSize, 0);
      ctx.lineTo(i * cellSize, height);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i * cellSize);
      ctx.lineTo(width, i * cellSize);
      ctx.stroke();
    }

    // Jarring Neon colors (Cyan vs. Magenta)
    const snakeColor = "#00ffff"; // Pure Cyan
    const snakeGlow = "rgba(0, 255, 255, 0.9)";
    const foodColor = "#ff00ff"; // Pure Magenta
    const foodGlow = "rgba(255, 0, 255, 0.9)";

    // Update & draw particles (glitch shards)
    const particles = particlesRef.current;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= p.decay;

      if (p.alpha <= 0) {
        particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 10;
      ctx.shadowColor = p.color;
      
      // Draw pixel shards rather than circles for glitch aesthetic
      ctx.fillRect(p.x - p.size/2, p.y - p.size/2, p.size, p.size);
      ctx.restore();
    }

    // Draw raw food pixel block
    const timeFactor = Date.now() / 100;
    const foodFlash = Math.sin(timeFactor) > 0;
    
    ctx.save();
    ctx.shadowBlur = 12;
    ctx.shadowColor = foodGlow;
    // Flashing pure square pixel
    ctx.fillStyle = foodFlash ? "#ffffff" : foodColor;
    ctx.fillRect(
      food.x * cellSize + 2,
      food.y * cellSize + 2,
      cellSize - 4,
      cellSize - 4
    );
    ctx.restore();

    // Draw snake segments with sharp, blocky retro squares
    snake.forEach((segment, idx) => {
      const isHead = idx === 0;
      const x = segment.x * cellSize;
      const y = segment.y * cellSize;

      ctx.save();
      ctx.shadowBlur = isHead ? 15 : 6;
      ctx.shadowColor = snakeGlow;

      if (isHead) {
        // Snake head is solid Cyan
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2);

        // Jarring dual-pixel eye sensors (Magenta eyes!)
        ctx.fillStyle = "#ff00ff";
        ctx.shadowBlur = 0;
        const eyeOffset = 4;
        const eyeSize = 3;

        if (directionRef.current === "UP") {
          ctx.fillRect(x + eyeOffset, y + eyeOffset, eyeSize, eyeSize);
          ctx.fillRect(x + cellSize - eyeOffset - eyeSize, y + eyeOffset, eyeSize, eyeSize);
        } else if (directionRef.current === "DOWN") {
          ctx.fillRect(x + eyeOffset, y + cellSize - eyeOffset - eyeSize, eyeSize, eyeSize);
          ctx.fillRect(x + cellSize - eyeOffset - eyeSize, y + cellSize - eyeOffset - eyeSize, eyeSize, eyeSize);
        } else if (directionRef.current === "LEFT") {
          ctx.fillRect(x + eyeOffset, y + eyeOffset, eyeSize, eyeSize);
          ctx.fillRect(x + eyeOffset, y + cellSize - eyeOffset - eyeSize, eyeSize, eyeSize);
        } else if (directionRef.current === "RIGHT") {
          ctx.fillRect(x + cellSize - eyeOffset - eyeSize, y + eyeOffset, eyeSize, eyeSize);
          ctx.fillRect(x + cellSize - eyeOffset - eyeSize, y + cellSize - eyeOffset - eyeSize, eyeSize, eyeSize);
        }
      } else {
        // Blocky segment with digital noise factor
        const opacity = Math.max(0.3, 1 - idx / snake.length);
        ctx.globalAlpha = opacity;
        ctx.fillStyle = snakeColor;
        ctx.fillRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
      }

      ctx.restore();
    });

    // Draw game overlay screens using VT323 pixel style
    if (gameState === "IDLE") {
      ctx.fillStyle = "rgba(0, 0, 0, 0.9)";
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.fillStyle = "#ff00ff";
      ctx.font = "bold 32px 'VT323', monospace";
      ctx.textAlign = "center";
      ctx.fillText("GRID_SYS_STANDBY_0x00", width / 2, height / 2 - 40);

      ctx.fillStyle = "#00ffff";
      ctx.font = "20px 'VT323', monospace";
      ctx.fillText("INPUT KEY: SPACEBAR", width / 2, height / 2 + 15);

      ctx.fillStyle = "#64748b";
      ctx.font = "16px 'VT323', monospace";
      ctx.fillText("MAP_INPUTS: ArrowKeys || WASDKeys", width / 2, height / 2 + 55);
      ctx.restore();
    } else if (gameState === "PAUSED") {
      ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.fillStyle = "#ff00ff";
      ctx.font = "bold 32px 'VT323', monospace";
      ctx.textAlign = "center";
      ctx.fillText("SEQUENCE_INTERRUPTED", width / 2, height / 2 - 10);
      
      ctx.fillStyle = "#00ffff";
      ctx.font = "20px 'VT323', monospace";
      ctx.fillText("[ TAP_SPACEBAR_TO_RESUME ]", width / 2, height / 2 + 30);
      ctx.restore();
    } else if (gameState === "GAME_OVER") {
      ctx.fillStyle = "rgba(0, 0, 0, 0.92)";
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.fillStyle = "#ef4444";
      ctx.font = "bold 34px 'VT323', monospace";
      ctx.textAlign = "center";
      ctx.fillText("CRITICAL_EXCEPTION_CORE_DUMP", width / 2, height / 2 - 40);

      ctx.fillStyle = "#00ffff";
      ctx.font = "22px 'VT323', monospace";
      ctx.fillText(`BUFFER_SCORE: ${score}`, width / 2, height / 2 + 5);

      if (score === highScore && score > 0) {
        ctx.fillStyle = "#ff00ff";
        ctx.fillText(">> NEW PEAK METRIC DETECTED <<", width / 2, height / 2 + 35);
      } else {
        ctx.fillStyle = "#64748b";
        ctx.font = "16px 'VT323', monospace";
        ctx.fillText("[ PRESS SPACE TO FORCE FLUSH ]", width / 2, height / 2 + 65);
      }
      ctx.restore();
    }

    // Interactive Scanline lines
    ctx.fillStyle = "rgba(255, 0, 255, 0.02)";
    for (let y = 0; y < height; y += 4) {
      ctx.fillRect(0, y, width, 2);
    }
  };

  // Glitch square shards on food hit
  const spawnParticles = (gridX: number, gridY: number, trackId: number) => {
    const canvas = snakeCanvasRef.current;
    if (!canvas) return;

    const cellSize = canvas.width / GRID_SIZE;
    const centerX = gridX * cellSize + cellSize / 2;
    const centerY = gridY * cellSize + cellSize / 2;

    const particles = particlesRef.current;
    const color = Math.random() > 0.5 ? "#00ffff" : "#ff00ff"; // Symmetrical shard color

    for (let i = 0; i < 18; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 4 + 1.5;
      particles.push({
        x: centerX,
        y: centerY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: color,
        alpha: 1.0,
        size: Math.random() * 4 + 2, // blocky shards
        decay: Math.random() * 0.05 + 0.03,
      });
    }
  };

  // --- 4. PLAYER & TRACK CONTROLS ---
  const handleTrackPlay = (track: Track) => {
    if (!hasInteracted) setHasInteracted(true);
    audioEngine.play(track);
    setActiveTrack(track);
    setIsPlaying(true);
    pushLog(`LOAD_MODULE: DECK_SWAP -> ${track.name.toUpperCase()}`, "SUCCESS");
  };

  const handlePlayPauseToggle = () => {
    if (!hasInteracted) setHasInteracted(true);
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
      pushLog("FREQ_GEN: SUSPENDED", "WARNING");
    } else {
      audioEngine.play(activeTrack);
      setIsPlaying(true);
      pushLog(`FREQ_GEN: EMITTING [${activeTrack.name.toUpperCase()}]`, "SUCCESS");
    }
  };

  const handleNextTrack = () => {
    const currentIndex = TRACKS.findIndex((t) => t.id === activeTrack.id);
    const nextIndex = (currentIndex + 1) % TRACKS.length;
    handleTrackPlay(TRACKS[nextIndex]);
  };

  const handlePrevTrack = () => {
    const currentIndex = TRACKS.findIndex((t) => t.id === activeTrack.id);
    const prevIndex = (currentIndex - 1 + TRACKS.length) % TRACKS.length;
    handleTrackPlay(TRACKS[prevIndex]);
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    audioEngine.setVolume(newVol);
  };

  const handleCutoffChange = (newCutoff: number) => {
    setCutoff(newCutoff);
    audioEngine.setSynthCutoff(newCutoff);
  };

  const handleEchoChange = (newEcho: number) => {
    setEcho(newEcho);
    audioEngine.setDelayAmount(newEcho);
  };

  return (
    <div className={`min-h-screen bg-black text-slate-100 flex flex-col font-tech select-none overflow-x-hidden relative ${
      screenTearActive ? "screen-tear crt-flicker" : ""
    }`}>
      
      {/* Background glitch static grid lines */}
      <div className="absolute inset-0 glitch-grid opacity-25 pointer-events-none z-0"></div>
      <div className="absolute inset-0 crt-static pointer-events-none z-20"></div>

      {/* RAW CYBERNETIC HEADER */}
      <header className="border-b border-magenta-500 bg-black/90 p-4 md:px-6 flex flex-col md:flex-row items-center justify-between shadow-[0_0_20px_rgba(255,0,255,0.15)] relative z-10">
        <div className="scan-bar"></div>
        
        <div className="flex items-center space-x-3 mb-2 md:mb-0">
          <div className="border border-cyan-400 p-2 bg-[#00050a] shadow-[0_0_8px_#00ffff]">
            <Cpu className="w-5 h-5 text-cyan-400 animate-pulse" />
          </div>
          <div>
            <h1 
              className="text-2xl md:text-3xl font-pixel tracking-widest text-[#00ffff] glitch-text"
              data-text="SYNTH_COGNITIVE_TERMINAL_0x89"
            >
              SYNTH_COGNITIVE_TERMINAL_0x89
            </h1>
            <p className="text-[10px] text-pink-500 font-mono tracking-wider">COGNITIVE_FEEDBACK_LOOP_CONNECTED</p>
          </div>
        </div>

        {/* Binary / Hex Status Indicators */}
        <div className="flex items-center space-x-4 md:space-x-6 text-xs bg-[#000000] border border-cyan-500/30 px-3.5 py-1.5 rounded-none shadow-[0_0_10px_rgba(0,255,255,0.1)]">
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-none bg-pink-500 animate-ping shadow-[0_0_5px_#ff00ff]"></span>
            <span className="text-slate-500 font-mono">CORE_STATE:</span>
            <span className="text-pink-500 font-bold uppercase">{isPlaying ? "STREAMING_ACTIVE" : "SYSTEM_IDLE"}</span>
          </div>
          <div className="h-4 w-px bg-cyan-500/20"></div>
          <div className="flex items-center space-x-2">
            <Trophy className="w-3.5 h-3.5 text-yellow-400" />
            <span className="text-slate-500 font-mono">RECORD:</span>
            <span className="text-[#00ffff] font-bold">{highScore.toString().padStart(4, "0")}</span>
          </div>
        </div>
      </header>

      {/* CENTRAL CORE GRID */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 relative z-10">
        
        {/* LEFT COLUMN: SYNTH FREQUENCY CONTROLS */}
        <section className="lg:col-span-4 flex flex-col space-y-6">
          
          {/* NOW PLAYING DISK */}
          <div className="bg-black/80 border border-cyan-500 rounded-none p-5 flex flex-col shadow-[0_0_15px_rgba(0,255,255,0.1)] relative overflow-hidden group">
            {/* Cyan header border */}
            <div className="absolute inset-x-0 top-0 h-1 bg-[#00ffff]"></div>

            <div className="flex items-center justify-between mb-4 border-b border-cyan-500/20 pb-2">
              <span className="text-xs font-mono text-cyan-400 flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 text-pink-500" /> MODULE_FREQ_DECK_A
              </span>
              <span className="text-xs font-mono text-[#ff00ff]">{activeTrack.bpm} HZ_BPM</span>
            </div>

            {/* Retro Vinyl Spin Vibe */}
            <div className="flex items-center space-x-4 mb-5">
              <div className="relative w-20 h-20 bg-slate-950 rounded-none flex-shrink-0 flex items-center justify-center border border-[#ff00ff]/50 shadow-[0_0_10px_rgba(255,0,255,0.2)]">
                {/* Spinning center disk */}
                <div className={`w-16 h-16 rounded-full border border-dashed flex items-center justify-center ${
                  isPlaying ? "animate-spin" : ""
                } border-cyan-400`} style={{ animationDuration: "14s" }}>
                  <div className="w-10 h-10 bg-slate-900 rounded-full flex items-center justify-center border border-pink-500">
                    <div className="w-3 h-3 bg-black rounded-full"></div>
                  </div>
                </div>
                <div className="absolute top-1 right-1 w-2 h-7 bg-slate-700 origin-top rotate-12 rounded"></div>
              </div>

              <div className="truncate">
                <h3 className="text-2xl font-pixel tracking-wider text-[#00ffff] uppercase truncate">
                  {activeTrack.name}
                </h3>
                <p className="text-[10px] text-pink-500 font-mono tracking-widest mt-0.5">{activeTrack.genre.toUpperCase()}</p>
                <p className="text-[11px] text-slate-400 leading-normal font-mono mt-1.5 line-clamp-2">
                  {activeTrack.description.toUpperCase()}
                </p>
              </div>
            </div>

            {/* FREQUENCY EMISSION STEPS (Sequencer) */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                  <span>FREQUENCY_EMISSION_STEPS</span>
                  <span className="text-[#00ffff] font-bold">BIT_STEP {(activeStep % 16) + 1}</span>
                </div>
                {/* 16 raw step blocks */}
                <div className="grid grid-cols-16 gap-1 bg-[#050505] p-2 border border-cyan-500/30">
                  {Array.from({ length: 16 }).map((_, stepIdx) => {
                    const isStepActive = activeStep % 16 === stepIdx;
                    const isQuarter = stepIdx % 4 === 0;
                    return (
                      <div
                        key={stepIdx}
                        className={`h-3 rounded-none transition-all duration-75 ${
                          isStepActive
                            ? "bg-pink-500 shadow-[0_0_8px_#ff00ff] scale-y-110"
                            : isQuarter
                            ? "bg-cyan-950"
                            : "bg-slate-900"
                        }`}
                      ></div>
                    );
                  })}
                </div>
              </div>

              {/* Console buttons */}
              <div className="flex items-center justify-between bg-black p-1 border border-pink-500/20">
                <button
                  onClick={handlePrevTrack}
                  className="p-2 bg-slate-950 border border-slate-800 text-cyan-400 hover:text-pink-500 hover:border-pink-500 transition-colors cursor-pointer font-pixel"
                  title="PREV_MODULE"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  onClick={handlePlayPauseToggle}
                  className={`w-12 h-12 flex items-center justify-center cursor-pointer transition-all duration-200 border-2 ${
                    isPlaying
                      ? "bg-pink-950/20 border-pink-500 text-pink-400 shadow-[0_0_12px_#ff00ff]"
                      : "bg-cyan-950/20 border-cyan-400 text-cyan-400 shadow-[0_0_12px_#00ffff]"
                  }`}
                  title={isPlaying ? "EMISSION_SUSPEND" : "EMISSION_ENGAGE"}
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5" />
                  ) : (
                    <Play className="w-5 h-5 ml-0.5" />
                  )}
                </button>

                <button
                  onClick={handleNextTrack}
                  className="p-2 bg-slate-950 border border-slate-800 text-cyan-400 hover:text-pink-500 hover:border-pink-500 transition-colors cursor-pointer font-pixel"
                  title="NEXT_MODULE"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {/* Master gain volume */}
              <div className="flex items-center space-x-3 bg-black px-3 py-2 border border-slate-800">
                <button
                  onClick={() => handleVolumeChange(volume === 0 ? 0.4 : 0)}
                  className="text-[#00ffff] hover:text-pink-500 transition-colors"
                >
                  {volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min="0"
                  max="0.8"
                  step="0.05"
                  value={volume}
                  onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                  className="flex-1 h-1 bg-slate-800 appearance-none cursor-pointer accent-pink-500"
                />
                <span className="text-[10px] font-mono text-cyan-400 w-8 text-right">
                  {Math.round(volume * 100)}%
                </span>
              </div>
            </div>
          </div>

          {/* FILTER ADJUSTMENTS */}
          <div className="bg-black/80 border border-pink-500 rounded-none p-5 shadow-[0_0_15px_rgba(255,0,255,0.1)]">
            <h3 className="text-xs font-mono text-[#ff00ff] uppercase tracking-widest mb-4 flex items-center gap-1.5 border-b border-pink-500/20 pb-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" /> FREQUENCY_ENVELOPE_REGISTRY_A
            </h3>

            <div className="space-y-5">
              {/* Filter Cutoff */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 font-mono text-[10px]">LPF_CUTOFF_SWEEP</span>
                  <span className="text-[#00ffff] font-mono text-[10px]">{cutoff} Hz</span>
                </div>
                <input
                  type="range"
                  min="200"
                  max="4000"
                  step="50"
                  value={cutoff}
                  onChange={(e) => handleCutoffChange(parseInt(e.target.value, 10))}
                  className="w-full h-1 bg-slate-900 appearance-none cursor-pointer accent-cyan-400"
                />
                <p className="text-[10px] text-slate-500 font-mono uppercase tracking-wider leading-relaxed">
                  MODULATE RESONANCE PROFILE: DRAG TO COARSE ADJUST CORNER FREQ.
                </p>
              </div>

              {/* Echo Delay feedback */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 font-mono text-[10px]">FEEDBACK_REFLECTION</span>
                  <span className="text-[#ff00ff] font-mono text-[10px]">{Math.round(echo * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.75"
                  step="0.05"
                  value={echo}
                  onChange={(e) => handleEchoChange(parseFloat(e.target.value))}
                  className="w-full h-1 bg-slate-900 appearance-none cursor-pointer accent-pink-500"
                />
                <p className="text-[10px] text-slate-500 font-mono uppercase tracking-wider leading-relaxed">
                  DECAY INTERPOLATOR: ENHANCES ECHO REFLECTION SHADOWS.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* CENTER COLUMN: INTERACTIVE ARCADE CABINET */}
        <section className="lg:col-span-5 flex flex-col items-center">
          
          <div className={`w-full bg-black border-4 rounded-none p-4 md:p-5 flex flex-col items-center relative transition-all duration-150 ${
            isBezelFlashing
              ? "border-pink-500 shadow-[0_0_25px_#ff00ff]"
              : "border-cyan-500 shadow-[0_0_20px_rgba(0,255,255,0.2)]"
          }`}>
            <div className="scan-bar"></div>

            {/* Cabinet frame subtitle */}
            <div className="absolute -top-3.5 left-1/2 transform -translate-x-1/2 bg-black border border-cyan-400 px-4 py-0.5 text-[10px] font-mono text-cyan-400 flex items-center gap-1.5 shadow-md">
              <Gamepad2 className="w-3 h-3 text-[#ff00ff]" /> SECTOR_ARCADE_GRID
            </div>

            {/* Score & Speed Panel */}
            <div className="w-full grid grid-cols-2 gap-4 mb-4 font-mono">
              {/* CURRENT SCORE */}
              <div className="bg-black border border-[#ff00ff]/30 p-2 rounded-none flex flex-col items-center shadow-inner relative overflow-hidden group">
                <span className="text-[10px] text-slate-500">DATA_COLLECTED</span>
                <span className="text-2xl font-black text-[#ff00ff] tracking-wider font-pixel shadow-text">
                  {score.toString().padStart(4, "0")}
                </span>
              </div>

              {/* DIFFICULTY CHIP */}
              <div className="bg-black border border-[#00ffff]/30 p-2 rounded-none flex flex-col items-center justify-center">
                <span className="text-[10px] text-slate-500 mb-1">INTERPOLATOR_RATE</span>
                <div className="flex space-x-1 text-[9px] font-bold">
                  {(["EASY", "MEDIUM", "HARD"] as const).map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => {
                        if (gameState === "IDLE" || gameState === "GAME_OVER") {
                          setDifficulty(lvl);
                          pushLog(`DIFFICULTY_ENGAGED: LEVEL -> ${lvl}`, "WARNING");
                        }
                      }}
                      disabled={gameState === "PLAYING"}
                      className={`px-1.5 py-0.5 rounded-none transition-all cursor-pointer ${
                        difficulty === lvl
                          ? "bg-[#ff00ff]/20 text-[#ff00ff] border border-[#ff00ff]/60 shadow-[0_0_5px_#ff00ff]"
                          : "text-slate-500 hover:text-slate-300 disabled:opacity-20"
                      }`}
                    >
                      {lvl === "EASY" ? "LVL_01" : lvl === "MEDIUM" ? "LVL_02" : "LVL_03"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* GAME AREA SCREEN BEZEL */}
            <div className="relative w-full aspect-square max-w-[400px] border-2 border-cyan-500 rounded-none overflow-hidden shadow-[inset_0_0_20px_rgba(0,255,255,0.4)] bg-[#010103] group">
              <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/10 to-black/20 pointer-events-none z-10"></div>
              
              <canvas
                ref={snakeCanvasRef}
                width={400}
                height={400}
                onClick={handleSpacebar}
                className="w-full h-full block cursor-pointer"
              />
            </div>

            {/* BUTTONS PANEL */}
            <div className="w-full mt-4 flex flex-col items-center">
              <div className="flex justify-between w-full space-x-3 mb-4">
                <button
                  onClick={handleSpacebar}
                  className={`flex-1 py-2 rounded-none text-xs font-mono font-bold tracking-wider transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer border ${
                    gameState === "PLAYING"
                      ? "bg-pink-950/20 text-pink-400 border-pink-500 hover:bg-pink-950/40"
                      : "bg-cyan-950/20 text-cyan-400 border-cyan-400 hover:bg-cyan-950/40 shadow-[0_0_10px_rgba(0,255,255,0.2)]"
                  }`}
                >
                  {gameState === "PLAYING" ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-pink-500" /> INTERRUPT_SEQUENCE
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 text-cyan-400 animate-pulse" /> EXECUTE_ALGORITHM
                    </>
                  )}
                </button>

                {(gameState === "PLAYING" || gameState === "PAUSED" || gameState === "GAME_OVER") && (
                  <button
                    onClick={resetGame}
                    className="px-4 py-2 bg-[#050005] hover:bg-[#1a001a] border border-[#ff00ff]/50 rounded-none text-xs font-mono font-bold text-pink-400 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer shadow-[0_0_8px_rgba(255,0,255,0.1)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> REBOOT_GRID
                  </button>
                )}
              </div>

              {/* ARCADE D-PAD */}
              <div className="relative w-32 h-32 md:w-36 md:h-36 flex items-center justify-center">
                <div className="absolute w-10 h-10 bg-black border border-cyan-500 z-10 shadow-[0_0_8px_#00ffff]"></div>

                {/* Arrow UP */}
                <button
                  onClick={() => changeDirection("UP")}
                  className={`absolute top-0 w-12 h-12 bg-black border rounded-none flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                    direction === "UP" ? "border-pink-500 text-pink-400 shadow-[0_0_10px_#ff00ff] bg-pink-950/20" : "border-slate-800 text-slate-400 hover:border-cyan-500 hover:text-cyan-400"
                  }`}
                  title="UP_DIR"
                >
                  ▲
                </button>

                {/* Arrow LEFT */}
                <button
                  onClick={() => changeDirection("LEFT")}
                  className={`absolute left-0 w-12 h-12 bg-black border rounded-none flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                    direction === "LEFT" ? "border-pink-500 text-pink-400 shadow-[0_0_10px_#ff00ff] bg-pink-950/20" : "border-slate-800 text-slate-400 hover:border-cyan-500 hover:text-cyan-400"
                  }`}
                  title="LEFT_DIR"
                >
                  ◀
                </button>

                {/* Arrow RIGHT */}
                <button
                  onClick={() => changeDirection("RIGHT")}
                  className={`absolute right-0 w-12 h-12 bg-black border rounded-none flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                    direction === "RIGHT" ? "border-pink-500 text-pink-400 shadow-[0_0_10px_#ff00ff] bg-pink-950/20" : "border-slate-800 text-slate-400 hover:border-cyan-500 hover:text-cyan-400"
                  }`}
                  title="RIGHT_DIR"
                >
                  ▶
                </button>

                {/* Arrow DOWN */}
                <button
                  onClick={() => changeDirection("DOWN")}
                  className={`absolute bottom-0 w-12 h-12 bg-black border rounded-none flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                    direction === "DOWN" ? "border-pink-500 text-pink-400 shadow-[0_0_10px_#ff00ff] bg-pink-950/20" : "border-slate-800 text-slate-400 hover:border-cyan-500 hover:text-cyan-400"
                  }`}
                  title="DOWN_DIR"
                >
                  ▼
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: COGNITIVE WAVEFORM & TELEMETRY STREAM */}
        <section className="lg:col-span-4 flex flex-col space-y-6">
          
          {/* SPECTROGRAM CARD */}
          <div className="bg-black/80 border border-cyan-500 rounded-none p-5 shadow-[0_0_15px_rgba(0,255,255,0.1)] flex flex-col">
            <h3 className="text-xs font-mono text-[#00ffff] uppercase tracking-widest mb-3.5 flex items-center justify-between border-b border-cyan-500/20 pb-2">
              <span className="flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-pink-500" /> OSCILLOSCOPE_CHANNEL_01
              </span>
              <span className="text-[10px] text-pink-500 animate-pulse">L/R CH_SYNC</span>
            </h3>

            {/* OSCILLOSCOPE CANVAS */}
            <div className="relative w-full h-32 rounded-none overflow-hidden border border-slate-800 bg-black shadow-[inset_0_0_10px_rgba(0,255,255,0.2)]">
              <canvas
                ref={visualizerCanvasRef}
                width={340}
                height={128}
                className="w-full h-full block"
              />
              <div className="absolute bottom-1 right-2 text-[8px] font-mono text-pink-500">
                {isPlaying ? "WAVEFORM_STREAMING" : "MONITOR_STANDBY"}
              </div>
            </div>
          </div>

          {/* TELEMETRY LOG PANEL */}
          <div className="bg-black/80 border border-[#ff00ff] rounded-none p-5 shadow-[0_0_15px_rgba(255,0,255,0.1)] flex-1 flex flex-col">
            <h3 className="text-xs font-mono text-pink-500 uppercase tracking-widest mb-3.5 flex items-center justify-between border-b border-pink-500/20 pb-2">
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-cyan-400" /> TELEMETRY_STREAM_LOGS
              </span>
              <span className="text-[10px] text-cyan-400 font-bold">[BUFFER_ONLINE]</span>
            </h3>

            {/* Raw Scrollable Logs */}
            <div className="flex-1 bg-black p-3 border border-slate-900 rounded-none overflow-y-auto max-h-[160px] font-mono text-[10px] space-y-2.5 scrollbar-thin scrollbar-thumb-pink-500/20 scrollbar-track-transparent">
              {terminalLogs.map((log, idx) => (
                <div key={idx} className="flex flex-col md:flex-row md:items-start md:space-x-2 border-b border-slate-950 pb-1.5 leading-relaxed">
                  <span className="text-slate-500 flex-shrink-0 select-none">[{log.timestamp}]</span>
                  <div className="flex-1">
                    <span className={`font-bold mr-1.5 ${
                      log.type === "SUCCESS" ? "text-cyan-400" :
                      log.type === "WARNING" ? "text-yellow-400" :
                      log.type === "CRITICAL" ? "text-red-500 animate-pulse" :
                      "text-pink-500"
                    }`}>
                      {log.type === "SUCCESS" ? "[OK]" :
                       log.type === "WARNING" ? "[WARN]" :
                       log.type === "CRITICAL" ? "[CRIT]" :
                       "[INFO]"}
                    </span>
                    <span className="text-slate-300 select-all">{log.message}</span>
                  </div>
                </div>
              ))}
              <div ref={logsEndRef} />
            </div>
          </div>

          {/* CYBERNETIC SOUNDBANKS */}
          <div className="bg-black/80 border border-cyan-500 rounded-none p-5 shadow-[0_0_15px_rgba(0,255,255,0.1)] flex-shrink-0">
            <h3 className="text-xs font-mono text-[#00ffff] uppercase tracking-widest mb-3.5 flex items-center justify-between border-b border-cyan-500/20 pb-2">
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-pink-500" /> CYBERNETIC_FREQ_BANKS
              </span>
              <span className="text-[10px] text-pink-500">[BANK_A]</span>
            </h3>

            <div className="grid grid-cols-3 gap-2">
              {TRACKS.map((track) => {
                const isActive = activeTrack.id === track.id;
                return (
                  <button
                    key={track.id}
                    onClick={() => handleTrackPlay(track)}
                    className={`p-2.5 rounded-none border text-center transition-all cursor-pointer flex flex-col items-center justify-center ${
                      isActive
                        ? "bg-pink-950/20 border-pink-500 text-pink-400 shadow-[0_0_10px_#ff00ff]"
                        : "bg-black border-slate-800 hover:border-cyan-500 hover:text-cyan-400"
                    }`}
                  >
                    <span className="text-xl font-pixel block font-bold leading-none mb-1 text-white">
                      M_0{track.id}
                    </span>
                    <span className="text-[9px] font-mono tracking-wider block opacity-80 uppercase truncate w-full">
                      {track.name.split(" ")[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

        </section>

      </main>

      {/* MATRIX RAW FOOTER */}
      <footer className="border-t border-[#ff00ff]/20 bg-black/95 py-4 px-6 text-center text-[10px] text-slate-500 flex flex-col md:flex-row items-center justify-between gap-4 font-mono relative z-10">
        <div className="scan-bar"></div>
        <div>
          <span>SECURED COGNITIVE TUNNELING // </span>
          <span className="text-cyan-400">CYBERPUNK_GLITCH_DYNAMICS</span>
        </div>
        <div className="flex gap-4">
          <span>🎮 INPUTS: [ArrowKeys / WASD] VECTOR_MAP</span>
          <span>[SPACEBAR] INTERRUPT_SEQUENCE</span>
        </div>
        <div>
          <span>GLITCH CORE © 2026 // ALL CORES ENGAGED</span>
        </div>
      </footer>

      {/* SEQUENCER AND EQUALIZER ANIMATION CSS */}
      <style>{`
        .grid-cols-16 {
          grid-template-columns: repeat(16, minmax(0, 1fr));
        }

        .shadow-text {
          text-shadow: 0 0 8px rgba(255, 0, 255, 0.8);
        }

        /* Customized slider tracks to look high-contrast */
        input[type="range"]::-webkit-slider-runnable-track {
          background: #0d0614;
          border: 1px solid rgba(255, 0, 255, 0.3);
          height: 4px;
        }

        input[type="range"]::-webkit-slider-thumb {
          border: 1px solid #ffffff;
          height: 12px;
          width: 8px;
          border-radius: 0px;
          background: #00ffff;
          cursor: pointer;
          -webkit-appearance: none;
          margin-top: -4px;
          box-shadow: 0 0 6px #00ffff;
        }
      `}</style>
    </div>
  );
}
