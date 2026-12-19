import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import "../../../src/i18n";

type Module = typeof import("../../../src/lazyModal");
type Loaded = { default: ComponentType<{ label: string }> };

// Module-level registry and warm-up flag: every test gets a fresh copy.
async function freshModule(): Promise<Module> {
  vi.resetModules();
  return import("../../../src/lazyModal");
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

const Form = ({ label }: { label: string }) => <div role="dialog">{label}</div>;

// What the production bundle looks like (rolldown output, 2026-12).
const ENTRY_URL = "https://trainnolimit.cn/assets/index-LyMiq4bX.js";
const ENTRY_SOURCE = 'd=(m.f||(m.f=["assets/ClientProfilePanel-BOT1Z4gW.css","assets/ExerciseModal-C0LP-hqn.js","assets/ExerciseModal-CvRgoQpN.css","assets/AddClientModal-D5D8yRRd.js"]))';
const builtLoader = (file: string) => {
  const loader = async () => ({ default: Form });
  loader.toString = () => "()=>q(()=>import(`./" + file + "`),__vite__mapDeps([66,1,3,7,4,67]))";
  return loader;
};

describe("lazyModal", () => {
  beforeEach(() => { vi.useRealTimers(); });

  it("says it is loading while the chunk downloads, then shows the modal", async () => {
    const { lazyModal } = await freshModule();
    const chunk = deferred<Loaded>();
    const Modal = lazyModal(() => chunk.promise);
    render(<div className="app"><Modal label="Create Exercise" /></div>);
    // A dead-looking click was the bug: something must render while pending.
    expect(await screen.findByRole("status")).toHaveTextContent("Loading");
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => { chunk.resolve({ default: Form }); await chunk.promise; });
    expect(await screen.findByRole("dialog")).toHaveTextContent("Create Exercise");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("explains a slow connection when the download drags on", async () => {
    vi.useFakeTimers();
    const { LazyModalNotice } = await freshModule();
    render(<div className="app"><LazyModalNotice /></div>);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    act(() => { vi.advanceTimersByTime(6100); });
    expect(screen.getByRole("status")).toHaveTextContent(/connection to the server is slow/);
  });

  it("finds a modal's script and stylesheet in the built bundle", async () => {
    const { chunkFilesFor } = await freshModule();
    expect(chunkFilesFor(String(builtLoader("ExerciseModal-C0LP-hqn.js")), ENTRY_SOURCE))
      .toEqual(["assets/ExerciseModal-C0LP-hqn.js", "assets/ExerciseModal-CvRgoQpN.css"]);
    // A modal without its own stylesheet warms the script alone.
    expect(chunkFilesFor(String(builtLoader("AddClientModal-D5D8yRRd.js")), ENTRY_SOURCE))
      .toEqual(["assets/AddClientModal-D5D8yRRd.js"]);
    // Dev server shape: nothing to warm, never a guess.
    expect(chunkFilesFor('() => import("/src/ExerciseModal.tsx")', ENTRY_SOURCE)).toEqual([]);
  });

  it("warms the cache with plain fetches, once, and never imports the chunk", async () => {
    const { lazyModal, warmLazyModals } = await freshModule();
    const exercise = vi.fn(builtLoader("ExerciseModal-C0LP-hqn.js"));
    exercise.toString = () => String(builtLoader("ExerciseModal-C0LP-hqn.js"));
    lazyModal(exercise);
    const fetched: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      fetched.push(url);
      return { ok: true, text: async () => (url === ENTRY_URL ? ENTRY_SOURCE : "") };
    }));
    await warmLazyModals(ENTRY_URL);
    expect(fetched).toEqual([
      ENTRY_URL,
      "https://trainnolimit.cn/assets/ExerciseModal-C0LP-hqn.js",
      "https://trainnolimit.cn/assets/ExerciseModal-CvRgoQpN.css",
    ]);
    // import() on a bad link poisons the page (reload or unstyled modal).
    expect(exercise).not.toHaveBeenCalled();
    await warmLazyModals(ENTRY_URL);
    expect(fetched).toHaveLength(3);
  });

  it("stays silent when the link is down or the page is the dev server", async () => {
    const { lazyModal, warmLazyModals } = await freshModule();
    lazyModal(builtLoader("ExerciseModal-C0LP-hqn.js"));
    const fetchMock = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    vi.stubGlobal("fetch", fetchMock);
    await expect(warmLazyModals(ENTRY_URL)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledOnce();

    const dev = await freshModule();
    dev.lazyModal(builtLoader("ExerciseModal-C0LP-hqn.js"));
    const devFetch = vi.fn();
    vi.stubGlobal("fetch", devFetch);
    await dev.warmLazyModals("http://localhost:5199/src/lazyModal.tsx");
    expect(devFetch).not.toHaveBeenCalled();
  });
});
