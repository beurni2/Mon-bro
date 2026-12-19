// What the tests stand in for: the safe areas, the phone's secure storage, the random id, the
// phone's AsyncStorage (its package's own mock) and the network's state (connected unless a test
// says otherwise). Each test file gets its own empty storage.
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
jest.mock("expo-secure-store", () => {
  const items = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
    __items: items,
    getItemAsync: jest.fn((key: string) => Promise.resolve(items.get(key) ?? null)),
    setItemAsync: jest.fn((key: string, value: string) => {
      items.set(key, value);
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((key: string) => {
      items.delete(key);
      return Promise.resolve();
    }),
  };
});
jest.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-0000000000aa" }));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual<object>("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-network", () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
  getNetworkStateAsync: jest.fn(() => Promise.resolve({ isConnected: true, isInternetReachable: true })),
}));
// The phone's files and pickers (src/pro/picked.ts, src/api/uploads.ts): a cache folder kept in
// memory, by address and size, and pickers that give what a test queued (tests/files.ts), else
// nothing, as if the person closed them. A `PUT` through `expo/fetch` goes to the same fetch the
// fake API answers (tests/fake-api.ts).
jest.mock("expo-file-system", () => {
  // Each file by address: its size, and its first bytes (the rest reads as zeros).
  const files = new Map<string, { size: number; head: number[] }>();
  const uriOf = (part: string | { uri: string }) => (typeof part === "string" ? part : part.uri);
  const content = (uri: string, length: number) => {
    const file = files.get(uri);
    const bytes = new Uint8Array(Math.min(length, file?.size ?? 0));
    bytes.set((file?.head ?? []).slice(0, bytes.length));
    return bytes;
  };
  class File {
    readonly uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map(uriOf).join("");
    }
    get exists() {
      return files.has(this.uri);
    }
    get size() {
      return files.get(this.uri)?.size ?? 0;
    }
    delete() {
      if (!files.delete(this.uri)) throw new Error("no such file");
    }
    bytes() {
      if (!files.has(this.uri)) return Promise.reject(new Error("no such file"));
      return Promise.resolve(content(this.uri, files.get(this.uri)?.size ?? 0));
    }
    open() {
      if (!files.has(this.uri)) throw new Error("no such file");
      const uri = this.uri;
      return {
        readBytesSync: (length: number) => content(uri, length),
        close: () => undefined,
      };
    }
  }
  class Directory {
    readonly uri: string;
    constructor(base: string | { uri: string }, name: string) {
      this.uri = `${uriOf(base).replace(/\/?$/, "/")}${name}/`;
    }
    get exists() {
      return [...files.keys()].some((uri) => uri.startsWith(this.uri));
    }
    delete() {
      for (const uri of [...files.keys()]) if (uri.startsWith(this.uri)) files.delete(uri);
    }
  }
  return {
    __files: files,
    File,
    Directory,
    FileMode: { ReadOnly: "r" },
    Paths: { cache: { uri: "file:///data/app/cache/" } },
  };
});
jest.mock("expo-image-picker", () => {
  const queue: unknown[] = [];
  const next = () => Promise.resolve(queue.shift() ?? { canceled: true, assets: null });
  return {
    __queue: queue,
    __camera: { granted: true },
    requestCameraPermissionsAsync: jest.fn(() => {
      const mocked = jest.requireMock<{ __camera: { granted: boolean } }>("expo-image-picker");
      return Promise.resolve(mocked.__camera);
    }),
    launchImageLibraryAsync: jest.fn(next),
    launchCameraAsync: jest.fn(next),
    UIImagePickerPreferredAssetRepresentationMode: { Compatible: "compatible" },
  };
});
jest.mock("expo-document-picker", () => {
  const queue: unknown[] = [];
  return {
    __queue: queue,
    getDocumentAsync: jest.fn(() => Promise.resolve(queue.shift() ?? { canceled: true, assets: null })),
  };
});
// The phone's microphone (src/requests/recorder.ts): a permission a test sets, and one recorder per
// screen whose recording, once stopped, is a file of `size` bytes in the cache's `Audio/` folder,
// `duration` milliseconds long. `failStart` makes the phone refuse to record; `finish` and `fail`
// tell the screen the recorder stopped on its own, or failed.
jest.mock("expo-audio", () => {
  const { useRef } = jest.requireActual<typeof import("react")>("react");
  const state = {
    permission: { granted: true, canAskAgain: true },
    answer: true,
    asked: 0,
    size: 4_000,
    duration: 5_000,
    failStart: false,
    started: 0,
    made: 0,
    listeners: [] as ((mockStatus: unknown) => void)[],
    finish: () => {
      for (const listener of state.listeners)
        listener({ id: "1", isFinished: true, hasError: false, error: null, url: null });
    },
    fail: () => {
      for (const listener of state.listeners)
        listener({ id: "1", isFinished: false, hasError: true, error: "interrupted", url: null });
    },
  };
  class Recorder {
    uri: string | null = null;
    recording = false;
    stopped = false;
    async prepareToRecordAsync() {
      if (state.failStart) throw new Error("no microphone");
      state.made += 1;
      this.uri = `file:///data/app/cache/Audio/recording-${String(state.made)}.m4a`;
      this.stopped = false;
      return Promise.resolve();
    }
    record() {
      this.recording = true;
      state.started += 1;
    }
    async stop() {
      if (!this.recording) throw new Error("not recording");
      this.recording = false;
      this.stopped = true;
      const files = jest.requireMock<{ __files: Map<string, { size: number; head: number[] }> }>(
        "expo-file-system",
      ).__files;
      if (this.uri) files.set(this.uri, { size: state.size, head: [] });
      return Promise.resolve();
    }
    getStatus() {
      return {
        canRecord: true,
        isRecording: this.recording,
        durationMillis: this.recording || this.stopped ? state.duration : 0,
        mediaServicesDidReset: false,
        url: this.uri,
      };
    }
  }
  return {
    __audio: state,
    AudioQuality: { MEDIUM: 64 },
    IOSOutputFormat: { MPEG4AAC: "aac " },
    getRecordingPermissionsAsync: () =>
      Promise.resolve({ ...state.permission, status: "undetermined", expires: "never" }),
    requestRecordingPermissionsAsync: () => {
      state.asked += 1;
      state.permission = { granted: state.answer, canAskAgain: state.answer };
      return Promise.resolve({ ...state.permission, status: state.answer ? "granted" : "denied", expires: "never" });
    },
    setAudioModeAsync: () => Promise.resolve(),
    useAudioRecorder: (_options: unknown, listener?: (mockStatus: unknown) => void) => {
      const held = useRef<Recorder | null>(null);
      held.current ??= new Recorder();
      if (listener && !state.listeners.includes(listener)) state.listeners.push(listener);
      return held.current;
    },
  };
});
jest.mock("expo/fetch", () => ({
  fetch: (url: string, init: RequestInit) => globalThis.fetch(url, init),
}));
