import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMediaSession } from "../../hooks/useMediaSession";

describe("useMediaSession", () => {
  const originalMediaMetadata = globalThis.MediaMetadata;
  const originalMediaSession = Object.getOwnPropertyDescriptor(navigator, "mediaSession");

  afterEach(() => {
    if (originalMediaMetadata === undefined) {
      Reflect.deleteProperty(globalThis, "MediaMetadata");
    } else {
      Object.defineProperty(globalThis, "MediaMetadata", {
        configurable: true,
        value: originalMediaMetadata,
      });
    }
    if (originalMediaSession) Object.defineProperty(navigator, "mediaSession", originalMediaSession);
    else Reflect.deleteProperty(navigator, "mediaSession");
  });

  it("registers system controls, updates position and clears handlers on unmount", () => {
    const actions = new Map<string, MediaSessionActionHandler | null>();
    const setActionHandler = vi.fn((action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      actions.set(action, handler);
    });
    const setPositionState = vi.fn();
    const session = {
      metadata: null as MediaMetadata | null,
      playbackState: "none" as MediaSessionPlaybackState,
      setActionHandler,
      setPositionState,
    };
    class TestMetadata {
      constructor(public init: MediaMetadataInit) {}
    }
    Object.defineProperty(globalThis, "MediaMetadata", { configurable: true, value: TestMetadata });
    Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });

    const onPlay = vi.fn();
    const onPause = vi.fn();
    const onSeek = vi.fn();
    const { unmount, rerender } = renderHook((position: number) => useMediaSession({
      videoId: "video-1",
      title: "A quiet morning",
      playing: true,
      currentTime: position,
      duration: 120,
      playbackRate: 1.5,
      onPlay,
      onPause,
      onSeek,
    }), { initialProps: 24 });

    expect((session.metadata as unknown as TestMetadata).init).toMatchObject({
      title: "A quiet morning",
      artist: "RamaMeTube",
    });
    expect(session.playbackState).toBe("playing");
    expect(setPositionState).toHaveBeenCalledWith({
      duration: 120,
      position: 24,
      playbackRate: 1.5,
    });

    const registrationsBeforeTimeUpdate = setActionHandler.mock.calls.length;
    rerender(27);
    expect(setActionHandler).toHaveBeenCalledTimes(registrationsBeforeTimeUpdate);
    expect(setPositionState).toHaveBeenLastCalledWith({
      duration: 120,
      position: 27,
      playbackRate: 1.5,
    });

    act(() => {
      actions.get("play")?.({} as MediaSessionActionDetails);
      actions.get("pause")?.({} as MediaSessionActionDetails);
      actions.get("seekforward")?.({ seekOffset: 8 } as MediaSessionActionDetails);
      actions.get("seekto")?.({ seekTime: 67 } as MediaSessionActionDetails);
    });
    expect(onPlay).toHaveBeenCalledOnce();
    expect(onPause).toHaveBeenCalledOnce();
    expect(onSeek).toHaveBeenNthCalledWith(1, 35);
    expect(onSeek).toHaveBeenNthCalledWith(2, 67);

    unmount();
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe("none");
    expect(actions.get("play")).toBeNull();
  });
});
