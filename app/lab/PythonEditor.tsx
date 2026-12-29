"use client";

import { useEffect, useRef } from "react";

interface Props {
  initialCode: string;
  onChange: (code: string) => void;
  readOnly?: boolean;
}

/**
 * CodeMirror 6 编辑器：体积小、移动端可输入；按需异步加载，不进入答题页主包。
 */
export function PythonEditor({ initialCode, onChange, readOnly = false }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<import("@codemirror/view").EditorView | null>(null);
  const stateModuleRef = useRef<typeof import("@codemirror/state") | null>(null);
  const readOnlyCompartmentRef = useRef<import("@codemirror/state").Compartment | null>(null);
  const onChangeRef = useRef(onChange);
  const readOnlyRef = useRef(readOnly);
  const initialCodeRef = useRef(initialCode);

  onChangeRef.current = onChange;
  readOnlyRef.current = readOnly;

  useEffect(() => {
    let disposed = false;
    const host = hostRef.current;
    if (!host) return;

    void (async () => {
      const [viewMod, stateMod, pythonMod, commandsMod, languageMod] = await Promise.all([
        import("@codemirror/view"),
        import("@codemirror/state"),
        import("@codemirror/lang-python"),
        import("@codemirror/commands"),
        import("@codemirror/language"),
      ]);
      if (disposed) return;

      stateModuleRef.current = stateMod;
      const readOnlyCompartment = new stateMod.Compartment();
      readOnlyCompartmentRef.current = readOnlyCompartment;

      const state = stateMod.EditorState.create({
        doc: initialCodeRef.current,
        extensions: [
          viewMod.lineNumbers(),
          viewMod.highlightActiveLineGutter(),
          viewMod.highlightActiveLine(),
          viewMod.drawSelection(),
          viewMod.dropCursor(),
          commandsMod.history(),
          languageMod.foldGutter(),
          languageMod.indentOnInput(),
          languageMod.bracketMatching(),
          languageMod.syntaxHighlighting(languageMod.defaultHighlightStyle, {
            fallback: true,
          }),
          pythonMod.python(),
          viewMod.keymap.of([
            ...commandsMod.defaultKeymap,
            ...commandsMod.historyKeymap,
            ...languageMod.foldKeymap,
            commandsMod.indentWithTab,
          ]),
          viewMod.EditorView.lineWrapping,
          viewMod.EditorView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
          }),
          viewMod.EditorView.theme({
            "&": {
              height: "100%",
              fontSize: "13px",
              backgroundColor: "#ffffff",
            },
            ".cm-scroller": {
              overflow: "auto",
              fontFamily:
                'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
              lineHeight: "1.65",
            },
            ".cm-content": {
              padding: "10px 0",
            },
            ".cm-gutters": {
              backgroundColor: "#f8fafc",
              borderRight: "1px solid #e5e7eb",
              color: "#94a3b8",
            },
            "&.cm-focused": {
              outline: "none",
            },
          }),
          readOnlyCompartment.of(
            stateMod.EditorState.readOnly.of(readOnlyRef.current),
          ),
        ],
      });

      const view = new viewMod.EditorView({ state, parent: host });
      viewRef.current = view;
    })();

    return () => {
      disposed = true;
      viewRef.current?.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    const stateMod = stateModuleRef.current;
    const compartment = readOnlyCompartmentRef.current;
    if (!view || !stateMod || !compartment) return;
    view.dispatch({
      effects: compartment.reconfigure(stateMod.EditorState.readOnly.of(readOnly)),
    });
  }, [readOnly]);

  return <div ref={hostRef} className="h-full min-h-0 w-full overflow-hidden" />;
}
