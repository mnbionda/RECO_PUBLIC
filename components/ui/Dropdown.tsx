import React, { useEffect, useRef, useState } from "react";
import {
  Dimensions,
  LayoutChangeEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type Option = { label: string; value: string };

type Props = {
  label?: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  displayValue?: (value: string) => string;
  onOpenChange?: (open: boolean) => void;

  /** Fine-tune the anchored position */
  offsetX?: number;
  offsetY?: number;
};

const GAP = 6;
const PAD = 8;
const DEFAULT_MENU_W = 220;
const DEFAULT_MENU_H = 260;

export default function Dropdown({
  label,
  value,
  options,
  onChange,
  displayValue,
  onOpenChange,
  offsetX = 0,
  offsetY = 0,
}: Props) {
  const btnRef = useRef<View>(null);

  // modal visibility and UI state
  const [visible, setVisible] = useState(false); // Modal mount/unmount
  const [ready, setReady] = useState(false);     // render menu only when positioned

  // anchor rect (in window coords)
  const [anchor, setAnchor] = useState({ x: 0, y: 0, w: 0, h: 0 });

  // menu size (approx then refine)
  const [menuSize, setMenuSize] = useState({ w: DEFAULT_MENU_W, h: DEFAULT_MENU_H });

  // computed position
  const [pos, setPos] = useState({ top: 0, left: 0, maxH: 300 });

  const labelText = displayValue ? displayValue(value) : value;

  const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

  const calcPosition = (a = anchor, mw = menuSize.w, mh = menuSize.h) => {
    const { width: vw, height: vh } = Dimensions.get("window");

    // Base horizontal: align left with button, then clamp
    let left = clamp(a.x, PAD, vw - PAD - mw);

    // Prefer below
    let top = a.y + a.h + GAP;
    let maxH = vh - top - PAD;

    // If not enough space below, flip above
    if (maxH < 140) {
      const desiredH = Math.min(mh || DEFAULT_MENU_H, vh - 2 * PAD);
      top = clamp(a.y - GAP - desiredH, PAD, vh - PAD - desiredH);
      maxH = Math.max(140, a.y - GAP - PAD);
    }

    // nudges
    left = clamp(left + offsetX, PAD, vw - PAD - mw);
    top = clamp(top + offsetY, PAD, vh - PAD - 100); // guard; actual maxH still limits height

    return { top, left, maxH };
  };

  // Open: pre-measure anchor, compute position, then show modal
  const open = () => {
    // @ts-ignore RNW supports measureInWindow
    btnRef.current?.measureInWindow?.((x: number, y: number, w: number, h: number) => {
      const a = { x, y, w, h };
      setAnchor(a);
      const firstPos = calcPosition(a, DEFAULT_MENU_W, DEFAULT_MENU_H);
      setPos(firstPos);
      setReady(true);         // we have a position before showing
      setVisible(true);       // mount modal
      onOpenChange?.(true);
    }) ?? ( // Fallback if measureInWindow not available
      (() => {
        setReady(false);
        setVisible(true);
        onOpenChange?.(true);
      })()
    );
  };

  const close = () => {
    setVisible(false);
    setReady(false);
    onOpenChange?.(false);
  };

  // Recalc when the real menu size is known (after first layout)
  const onMenuLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const mw = width || DEFAULT_MENU_W;
    const mh = height || DEFAULT_MENU_H;
    setMenuSize({ w: mw, h: mh });
    setPos(calcPosition(anchor, mw, mh));
  };

  // Recalc on window change
  useEffect(() => {
    const sub = Dimensions.addEventListener?.("change", () => {
      if (visible) {
        // @ts-ignore
        btnRef.current?.measureInWindow?.((x: number, y: number, w: number, h: number) => {
          const a = { x, y, w, h };
          setAnchor(a);
          setPos(calcPosition(a, menuSize.w, menuSize.h));
        });
      }
    });
    return () => {
      // @ts-ignore
      sub?.remove?.();
    };
  }, [visible, menuSize.w, menuSize.h, offsetX, offsetY]);

  return (
    <View ref={btnRef} style={styles.wrap}>
      <TouchableOpacity style={styles.btn} onPress={() => (visible ? close() : open())}>
        <Text style={styles.btnText}>{labelText}</Text>
        <Text style={styles.caret}>{visible ? "▲" : "▼"}</Text>
      </TouchableOpacity>

      <Modal transparent visible={visible} animationType="fade" onRequestClose={close}>
        <View style={styles.modalRoot}>
          {/* outside click */}
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
          {/* anchored menu; render ONLY when positioned */}
          {ready && (
            <View
              onLayout={onMenuLayout}
              style={[
                styles.menu,
                {
                  top: pos.top,
                  left: pos.left,
                },
              ]}
            >
              <ScrollView
                style={{ maxHeight: pos.maxH }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.menuContent}
              >
                {options.map((o) => (
                  <TouchableOpacity key={o.value} style={styles.item} onPress={() => { onChange(o.value); close(); }}>
                    <Text style={[styles.itemText, o.value === value && styles.itemActive]}>
                      {o.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "relative" },
  btn: {
    backgroundColor: "#1D2125",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  btnText: { color: "#E8ECEF", fontSize: 14, fontWeight: "600" },
  caret: { color: "#9AA4AE", fontSize: 12 },
  modalRoot: { flex: 1 },
  menu: {
    position: "absolute",
    backgroundColor: "#22272B",
    borderRadius: 10,
    paddingVertical: 6,
    minWidth: DEFAULT_MENU_W,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  menuContent: {},
  item: { paddingVertical: 10, paddingHorizontal: 12 },
  itemText: { color: "#C8D0D6" },
  itemActive: { color: "#63E6BE", fontWeight: "700" },
});
