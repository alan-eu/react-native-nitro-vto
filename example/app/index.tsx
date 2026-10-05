import { VtoView, type VtoBackend, type VtoViewMethods } from "@alaneu/react-native-nitro-vto";
import { useEffect, useRef, useState } from "react";
import { PermissionsAndroid, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";

// static.alan.com sends no CORS headers, so on web the models the repo ships
// (misc/models, copied to public/glbs) are served from the dev server.
const webUrl = (url: string) => (Platform.OS === "web" ? `/glbs/${url.split("/").pop()}` : url);

const MODELS = [
  { name: "Calypso", url: "https://static.alan.com/shop/vto/878082.glb" },
  { name: "Nénuphar", url: "https://static.alan.com/shop/vto/680048.glb" },
  { name: "Bodie crystal", url: "https://static.alan.com/shop/vto/test/bodie-opt-sbf-crystal-with-english-oak_medium_a.glb" },
  { name: "EA3177", url: "https://static.alan.com/shop/vto/0EA3177509053.glb" },
];

// The three.js / react-native-webgpu renderer (POC.md).
export default function WebGpuVto() {
  // iOS prompts for camera access when the AR session starts.
  const [hasPermission, setHasPermission] = useState(Platform.OS !== "android");
  const [model, setModel] = useState(0);
  const [debug, setDebug] = useState(false);
  const [glassesShown, setGlassesShown] = useState(true);
  const [status, setStatus] = useState("starting…");
  const [stats, setStats] = useState("");
  // "mediapipe" forces the fallback, to test it on AR-capable phones.
  const [backend, setBackend] = useState<VtoBackend>("auto");
  const vto = useRef<VtoViewMethods>(null);
  const t0 = useRef(performance.now());

  useEffect(() => {
    if (Platform.OS !== "android") return;
    PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).then((r) =>
      setHasPermission(r === PermissionsAndroid.RESULTS.GRANTED)
    );
  }, []);

  useEffect(() => {
    t0.current = performance.now();
  }, [model]);
  useEffect(() => {
    console.log(`[vto-example] ${status}`);
  }, [status]);
  const since = () => `${Math.round(performance.now() - t0.current)}ms`;

  return (
    <View style={styles.root}>
      {hasPermission ? (
        <VtoView
          key={backend}
          ref={vto}
          backend={backend}
          style={StyleSheet.absoluteFill}
          modelUrl={webUrl(MODELS[model].url)}
          // Web test runs: ?video=<url> plays a file instead of the webcam.
          {...(Platform.OS === "web" ? { webVideoUrl: new URLSearchParams(globalThis.location?.search).get("video") ?? undefined } : {})}
          debug={debug}
          onModelLoaded={(url) => setStatus(`loaded ${url.split("/").pop()} in ${since()}`)}
          onFaceTracked={() => setStatus((s) => `${s} · face tracked`)}
          onGlassesDisplayed={() => setStatus((s) => `${s} · displayed after ${since()}`)}
          onArUnavailable={(reason) => setStatus(`AR unavailable: ${reason}`)}
          onError={(message) => setStatus(`error: ${message}`)}
          onStats={(s) => {
            setStats(s);
            console.log(`[vto-example] ${s}`);
          }}
        />
      ) : (
        <Text style={styles.status}>Camera permission required</Text>
      )}
      <View style={styles.hud} pointerEvents="box-none">
        <Text style={styles.status}>{status}</Text>
        <Text style={styles.status}>{stats}</Text>
        <View style={styles.row}>
          <Button label={MODELS[model].name} onPress={() => setModel((m) => (m + 1) % MODELS.length)} />
          <Button label={debug ? "Occluder: on" : "Occluder: off"} onPress={() => setDebug((d) => !d)} />
          {Platform.OS !== "android" ? null : (
            <Button
              label={`Backend: ${backend}`}
              onPress={() => {
                setStatus("starting…");
                setBackend((b) => (b === "auto" ? "mediapipe" : "auto"));
              }}
            />
          )}
          <Button
            label={glassesShown ? "Hide glasses" : "Show glasses"}
            onPress={() => {
              if (glassesShown) vto.current?.hideGlasses();
              else vto.current?.showGlasses();
              setGlassesShown((g) => !g);
            }}
          />
        </View>
      </View>
    </View>
  );
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={styles.button} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  hud: { position: "absolute", left: 0, right: 0, top: 56, paddingHorizontal: 12, gap: 6 },
  status: { color: "#fff", fontSize: 12, textShadowColor: "#000", textShadowRadius: 3 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  button: { backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  buttonText: { color: "#fff", fontSize: 12 },
});
