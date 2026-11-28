"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Lets the user choose which microphone voice input uses.
 *
 * The browser's Web Speech API listens to the system default mic unless it is given a specific audio track:
 * `SpeechRecognition.start(track)`. Only Chromium-based browsers support that argument (Chrome/Edge 135+). Elsewhere the argument
 * is silently ignored, so there the picker is disabled and says the system default is always used, instead of pretending to work.
 */
export type MicDevice = { id: string; label: string };
const KEY = "micDeviceId";
const MIN_CHROMIUM = 135;

function chromiumVersion(): number {
  const brands = (navigator as unknown as { userAgentData?: { brands?: { brand: string; version: string }[] } }).userAgentData?.brands;
  const b = brands?.find((x) => /^(Chromium|Google Chrome|Microsoft Edge)$/.test(x.brand));
  return b ? Number(b.version) || 0 : 0;
}

export function useMicrophone() {
  const [supported, setSupported] = useState(false); // can this browser bind recognition to a chosen mic?
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [deviceId, setDeviceIdState] = useState(""); // "" = system default
  const [denied, setDenied] = useState(false); // mic permission was refused when listing devices
  const stream = useRef<MediaStream | null>(null);
  const streamFor = useRef("");

  const enumerate = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(
        list
          .filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications")
          .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` })),
      );
    } catch { /* no device access */ }
  }, []);

  const release = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    streamFor.current = "";
  }, []);

  useEffect(() => {
    const ok = Boolean(navigator.mediaDevices?.enumerateDevices) && chromiumVersion() >= MIN_CHROMIUM;
    // Browser-only capability check and saved choice: can't be read during server rendering, so they are set after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(ok);
    try { setDeviceIdState(localStorage.getItem(KEY) ?? ""); } catch { /* storage unavailable */ }
    if (!ok) return;
    void enumerate();
    navigator.mediaDevices.addEventListener("devicechange", enumerate); // a headset was plugged in or removed
    return () => { navigator.mediaDevices.removeEventListener("devicechange", enumerate); release(); };
  }, [enumerate, release]);

  const setDeviceId = useCallback((id: string) => {
    release();
    setDeviceIdState(id);
    try {
      if (id) localStorage.setItem(KEY, id);
      else localStorage.removeItem(KEY);
    } catch { /* storage unavailable */ }
  }, [release]);

  /** Device names are hidden until the page has mic permission, so ask once (and immediately let go), then list the devices. */
  const refresh = useCallback(async () => {
    if (!supported) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      setDenied(false);
    } catch {
      setDenied(true);
    }
    await enumerate();
  }, [supported, enumerate]);

  /**
   * The audio track to hand to SpeechRecognition.start(), or undefined to use the system default. Reuses one live track while the
   * same device stays selected. If the chosen mic has gone away, forgets it, tells the user via onProblem, and uses the default.
   */
  const acquire = useCallback(async (onProblem?: (msg: string) => void): Promise<MediaStreamTrack | undefined> => {
    if (!supported || !deviceId) return undefined;
    const live = stream.current?.getAudioTracks()[0];
    if (live && live.readyState === "live" && streamFor.current === deviceId) return live;
    release();
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } } });
      streamFor.current = deviceId;
      return stream.current.getAudioTracks()[0];
    } catch {
      setDeviceId("");
      onProblem?.("The microphone you picked isn't available, so the system default is being used.");
      return undefined;
    }
  }, [supported, deviceId, release, setDeviceId]);

  return { supported, devices, deviceId, denied, setDeviceId, refresh, acquire, release };
}

export type Microphone = ReturnType<typeof useMicrophone>;
