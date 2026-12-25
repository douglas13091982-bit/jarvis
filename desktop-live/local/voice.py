"""Offline Pipecat worker. JSON lines over inherited pipes only, no API credentials."""

import asyncio
import base64
import json
import os
import re
import sys

os.environ.update(OMP_NUM_THREADS="2", OPENBLAS_NUM_THREADS="1", LOGURU_LEVEL="ERROR")
import numpy as np
import sherpa_onnx as so
from pipecat.frames.frames import EndFrame, InputAudioRawFrame, TextFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineWorker
from pipecat.processors.frame_processor import FrameProcessor
from pipecat.workers.runner import WorkerRunner


def send(kind, **kwargs):
    print(json.dumps(dict(kind=kind, **kwargs), ensure_ascii=True), flush=True)


def load_voice():
    d = "vits-piper-pt_BR-faber-medium/"
    vits = so.OfflineTtsVitsModelConfig(
        model=d + "pt_BR-faber-medium.onnx", tokens=d + "tokens.txt", data_dir=d + "espeak-ng-data"
    )
    return so.OfflineTts(
        so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(vits=vits, num_threads=2))
    )


class Listen(FrameProcessor):
    def __init__(self, emit):
        super().__init__()
        self.emit = emit
        self.paused = False
        self.vad_config = so.VadModelConfig()
        self.vad_config.silero_vad.model = "silero_vad.onnx"
        self.vad_config.silero_vad.min_silence_duration = 0.78
        self.vad_config.silero_vad.min_speech_duration = 0.22
        self.vad_config.silero_vad.max_speech_duration = 22
        self.vad = so.VoiceActivityDetector(self.vad_config, buffer_size_in_seconds=30)
        prefix = "sherpa-onnx-whisper-tiny/tiny-"
        self.rec = so.OfflineRecognizer.from_whisper(
            encoder=prefix + "encoder.int8.onnx",
            decoder=prefix + "decoder.int8.onnx",
            tokens=prefix + "tokens.txt",
            language="pt",
            num_threads=2,
        )

    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        if not isinstance(frame, InputAudioRawFrame):
            await self.push_frame(frame, direction)
            return
        if self.paused:
            return
        self.vad.accept_waveform(np.frombuffer(frame.audio, dtype="<i2").astype(np.float32) / 32768)
        if self.vad.empty():
            return
        self.paused = True
        self.emit("thinking")
        stream = self.rec.create_stream()
        stream.accept_waveform(16000, self.vad.front.samples)
        self.vad.reset()
        self.rec.decode_stream(stream)
        text = stream.result.text.strip()[:1200]
        if not re.search(r"\w", text):
            self.paused = False
            self.emit("ready")
        else:
            self.emit("heard", text=text)


class Speak(FrameProcessor):
    def __init__(self, tts, listener, emit):
        super().__init__()
        self.tts, self.listener, self.emit = tts, listener, emit

    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        if not isinstance(frame, TextFrame):
            await self.push_frame(frame, direction)
            return
        text = re.sub(r"https?://\S+|[*#_`]", " ", frame.text)[:550].strip()
        audio = self.tts.generate(text or "Confira a resposta no painel.")
        samples = np.clip(np.asarray(audio.samples) * 32000, -32768, 32767).astype("<i2")
        if not len(samples) or audio.sample_rate != 22050:
            self.emit("error")
            return
        self.emit("audio", pcm=base64.b64encode(samples[: 22050 * 45]).decode("ascii"))
        self.listener.paused = False


async def main(test):
    events = asyncio.Queue()

    def emit(kind, **data):
        if test:
            events.put_nowait((kind, data))
        else:
            send(kind, **data)

    tts = load_voice()
    listener = Listen(emit)
    p = Pipeline([listener, Speak(tts, listener, emit)])
    worker = PipelineWorker(
        p, idle_timeout_secs=None, enable_rtvi=False, enable_turn_tracking=False
    )

    async def feed(pcm):
        await worker.queue_frame(InputAudioRawFrame(audio=pcm, sample_rate=16000, num_channels=1))

    async def input_loop():
        if test:
            phrase = tts.generate("Qual é a capital do Brasil?")
            x = np.array(phrase.samples)
            samples = np.interp(np.arange(0, len(x), 22050 / 16000), np.arange(len(x)), x)
            pcm = bytes(8192) + (samples * 32000).astype("<i2").tobytes() + bytes(48000)
            for i in range(0, len(pcm) - 1023, 1024):
                await feed(pcm[i : i + 1024])
            assert (await events.get())[0] == "thinking"
            kind, data = await events.get()
            assert kind == "heard" and len(data["text"]) > 4, data
            print("Whisper PT:", ascii(data["text"]))
            await worker.queue_frame(TextFrame(text="Bom dia. A voz local está funcionando."))
            kind, data = await events.get()
            assert kind == "audio" and len(base64.b64decode(data["pcm"])) > 20000
            print("Pipecat + Silero + Whisper + Piper PT-BR OK")
        else:
            emit("ready")
            while line := await asyncio.to_thread(sys.stdin.buffer.readline, 16384):
                msg = json.loads(line)
                if "pcm" in msg:
                    pcm = base64.b64decode(msg["pcm"], validate=True)
                    if len(pcm) == 1024:
                        await feed(pcm)
                elif "say" in msg:
                    await worker.queue_frame(TextFrame(text=msg["say"]))
        await worker.queue_frame(EndFrame())

    runner = WorkerRunner(handle_sigint=False)
    await runner.add_workers(worker)
    await asyncio.gather(runner.run(), input_loop())


if __name__ == "__main__":
    test = "--test" in sys.argv
    asyncio.run(asyncio.wait_for(main(True), 55) if test else main(False))
