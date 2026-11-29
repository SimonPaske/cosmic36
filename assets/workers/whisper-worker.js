// On-device speech-to-text (Whisper, via transformers.js). Runs off the main
// thread; audio never leaves the device. The library and the ~77 MB model
// are downloaded once and then cached by the browser.

const LIBRARY = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1";
const MODEL = "onnx-community/whisper-base";

let transcriberPromise = null;

function load() {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const { pipeline } = await import(LIBRARY);
      return pipeline("automatic-speech-recognition", MODEL, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (p) => {
          if (p.status === "progress" && p.total) {
            self.postMessage({ type: "progress", file: p.file, loaded: p.loaded, total: p.total });
          }
        }
      });
    })();
    transcriberPromise.catch(() => {
      transcriberPromise = null;
    });
  }
  return transcriberPromise;
}

self.onmessage = async ({ data }) => {
  if (data?.type !== "transcribe") return;
  try {
    const transcriber = await load();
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
