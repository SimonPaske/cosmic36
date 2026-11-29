// On-device speech-to-text (Whisper, via transformers.js). Runs off the main
// thread; audio never leaves the device. The library and the models are
// downloaded once and then cached by the browser.
//
// Two models:
//   standard — whisper-base (~80 MB), CPU (WebAssembly)
//   high     — whisper-large-v3-turbo (~620 MB), GPU (WebGPU) when available,
//              otherwise CPU. Much better for Lithuanian (FLEURS test: 34% vs 88% WER).

const LIBRARY = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1";

const MODELS = {
  standard: { id: "onnx-community/whisper-base", gpu: null, cpu: "q8" },
  high: {
    id: "onnx-community/whisper-large-v3-turbo",
    gpu: { encoder_model: "q4", decoder_model_merged: "q4f16" },
    cpu: "q4"
  }
};

const loaded = new Map(); // model key → Promise<pipeline>

async function hasWebGPU() {
  try {
    return !!(self.navigator?.gpu && (await self.navigator.gpu.requestAdapter()));
  } catch {
    return false;
  }
}

function load(key) {
  if (!loaded.has(key)) {
    const promise = (async () => {
      const spec = MODELS[key] || MODELS.standard;
      const { pipeline } = await import(LIBRARY);
      const gpu = spec.gpu && (await hasWebGPU());
      return pipeline("automatic-speech-recognition", spec.id, {
        dtype: gpu ? spec.gpu : spec.cpu,
        device: gpu ? "webgpu" : "wasm",
        progress_callback: (p) => {
          if (p.status === "progress" && p.total) {
            self.postMessage({ type: "progress", model: key, file: p.file, loaded: p.loaded, total: p.total });
          }
        }
      });
    })();
    promise.catch(() => loaded.delete(key));
    loaded.set(key, promise);
  }
  return loaded.get(key);
}

self.onmessage = async ({ data }) => {
  if (data?.type !== "transcribe") return;
  try {
    const transcriber = await load(data.model);
    self.postMessage({ type: "status", id: data.id, status: "transcribing" });
    const output = await transcriber(data.audio, {
      language: data.language,
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5
    });
    self.postMessage({ type: "result", id: data.id, text: String(output?.text || "").trim() });
  } catch (error) {
    self.postMessage({ type: "error", id: data.id, message: String(error?.message || error) });
  }
};
