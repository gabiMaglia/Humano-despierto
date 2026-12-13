import { describe, expect, it } from "vitest";
import { autoplayAllowed, completionState, isVideoWatched } from "./completion";

const base = { hasReading: true, canTrack: true, hasVideo: false, videoWatched: false, confirmed: false, completed: false };

describe("isVideoWatched", () => {
  it("usa el 90 % en enteros, igual que la base", () => {
    expect(isVideoWatched(90, 100)).toBe(true);
    expect(isVideoWatched(89, 100)).toBe(false);
    expect(isVideoWatched(0, 0)).toBe(false);
  });
});

describe("completionState", () => {
  it("sin lectura no hay botón: el video se completa solo", () => {
    expect(completionState({ ...base, hasReading: false, hasVideo: true })).toBe("hidden");
  });
  it("quien no cursa (visitante, docente) no ve el botón", () => {
    expect(completionState({ ...base, canTrack: false })).toBe("hidden");
  });
  it("solo lectura: el botón está listo", () => {
    expect(completionState(base)).toBe("ready");
  });
  it("con video sin ver: deshabilitado y lo dice", () => {
    expect(completionState({ ...base, hasVideo: true })).toBe("needs-video");
  });
  it("con video visto: listo", () => {
    expect(completionState({ ...base, hasVideo: true, videoWatched: true })).toBe("ready");
  });
  it("lectura confirmada pero falta el video: espera", () => {
    expect(completionState({ ...base, hasVideo: true, confirmed: true })).toBe("waiting-video");
  });
  it("completada gana sobre todo", () => {
    expect(completionState({ ...base, hasVideo: true, confirmed: true, completed: true })).toBe("done");
  });
});

describe("autoplayAllowed", () => {
  it("solo video: el autoavance activado cuenta y navega", () => {
    expect(autoplayAllowed({ autoplay: true, hasReading: false, readConfirmed: false })).toBe(true);
  });
  it("autoavance apagado: nunca", () => {
    expect(autoplayAllowed({ autoplay: false, hasReading: false, readConfirmed: false })).toBe(false);
  });
  it("con lectura sin confirmar no avanza sola aunque esté activado", () => {
    expect(autoplayAllowed({ autoplay: true, hasReading: true, readConfirmed: false })).toBe(false);
  });
  it("con la lectura ya confirmada, avanza", () => {
    expect(autoplayAllowed({ autoplay: true, hasReading: true, readConfirmed: true })).toBe(true);
  });
});
