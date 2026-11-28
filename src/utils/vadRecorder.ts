export interface VADStats {
  noisy: boolean;
  tooQuiet: boolean;
  noiseFloor: number;
  peakRms: number;
  avgRms: number;
  speechRatio: number;
}

export class MandiVoiceRecorder {
  private onLevel?: (level: number) => void;
  private mediaRecorder: MediaRecorder | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private chunks: BlobPart[] = [];
  private rafId: number | null = null;
  private samples: number[] = [];
  private recordedMimeType = 'audio/webm';

  constructor(opts: { onLevel?: (level: number) => void } = {}) {
    this.onLevel = opts.onLevel;
  }

  async start(): Promise<void> {
    this.chunks = [];
    this.samples = [];

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioContext = new AudioCtx();
    const source = this.audioContext.createMediaStreamSource(this.stream);
    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 512;
    source.connect(this.analyser);

    const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
    const monitor = () => {
      if (!this.analyser) return;
      this.analyser.getByteTimeDomainData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const val = (dataArray[i] - 128) / 128;
        sum += val * val;
      }
      const rms = Math.sqrt(sum / dataArray.length);
      this.samples.push(rms);
      if (this.onLevel) this.onLevel(rms);
      this.rafId = requestAnimationFrame(monitor);
    };
    this.rafId = requestAnimationFrame(monitor);

    const preferredTypes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';

    this.mediaRecorder = mimeType
      ? new MediaRecorder(this.stream, { mimeType })
      : new MediaRecorder(this.stream);
    this.recordedMimeType = this.mediaRecorder.mimeType || mimeType || 'audio/webm';

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.mediaRecorder.start(100);
  }

  async stop(): Promise<{ audioBase64: string; mimeType: string; vadStats: VADStats }> {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    const vadStats = this.evaluateVAD();

    const audioBlob = await new Promise<Blob>((resolve) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
        resolve(new Blob(this.chunks, { type: this.recordedMimeType }));
        return;
      }
      this.mediaRecorder.onstop = () => {
        resolve(new Blob(this.chunks, { type: this.recordedMimeType }));
      };
      this.mediaRecorder.stop();
    });

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
    }
    if (this.audioContext && this.audioContext.state !== 'closed') {
      await this.audioContext.close();
    }
    this.analyser = null;

    const audioBase64 = await blobToBase64(audioBlob);
    return {
      audioBase64,
      mimeType: audioBlob.type || this.recordedMimeType,
      vadStats,
    };
  }

  evaluateVAD(): VADStats {
    if (this.samples.length < 5) {
      return {
        noisy: false,
        tooQuiet: true,
        noiseFloor: 0,
        peakRms: 0,
        avgRms: 0,
        speechRatio: 0,
      };
    }
    const sorted = [...this.samples].sort((a, b) => a - b);
    const noiseFloor = sorted[Math.floor(sorted.length * 0.2)] || 0.001;
    const peakRms = sorted[sorted.length - 1] || 0;
    const avgRms = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    const speechRatio = peakRms / Math.max(noiseFloor, 0.002);

    const noisy = noiseFloor > 0.09 && speechRatio < 2.2;
    const tooQuiet = peakRms < 0.015;
    return { noisy, tooQuiet, noiseFloor, peakRms, avgRms, speechRatio };
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
