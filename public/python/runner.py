"""Pyodide 内执行用户 Python 代码：捕获 stdout/stderr、提供 input()、收集 turtle 指令。"""
import builtins
import json
import sys
import traceback

import turtle as _turtle

MAX_OUTPUT_BYTES = 20 * 1024
TRUNCATED_NOTICE = "\n…（输出过长已截断）"


class _Capture:
    def __init__(self, limit):
        self._limit = limit
        self._parts = []
        self._size = 0
        self._truncated = False

    def write(self, data):
        if not isinstance(data, str):
            data = str(data)
        if self._truncated:
            return len(data)
        encoded = data.encode("utf-8")
        if self._size + len(encoded) > self._limit:
            remaining = max(0, self._limit - self._size)
            chunk = encoded[:remaining].decode("utf-8", errors="ignore")
            self._parts.append(chunk)
            self._parts.append(TRUNCATED_NOTICE)
            self._size = self._limit
            self._truncated = True
        else:
            self._parts.append(data)
            self._size += len(encoded)
        return len(data)

    def flush(self):
        return None

    def isatty(self):
        return False

    def getvalue(self):
        return "".join(self._parts)


def run_user_code(code: str, stdin_text: str) -> str:
    lines = stdin_text.splitlines()
    line_index = 0

    def fake_input(prompt=""):
        nonlocal line_index
        if prompt:
            sys.stdout.write(str(prompt))
        if line_index >= len(lines):
            raise EOFError("输入不足，请在「运行输入」中补充（每行一条）")
        value = lines[line_index]
        line_index += 1
        return value

    out = _Capture(MAX_OUTPUT_BYTES)
    err = _Capture(MAX_OUTPUT_BYTES)
    old_stdout, old_stderr, old_input = sys.stdout, sys.stderr, builtins.input
    sys.stdout = out
    sys.stderr = err
    builtins.input = fake_input
    ok = True
    _turtle._reset_all()
    try:
        namespace = {"__name__": "__main__", "__builtins__": builtins}
        compiled = compile(code, "<user_code>", "exec")
        exec(compiled, namespace)
    except SystemExit as exc:
        if exc.code not in (None, 0):
            ok = False
            err.write("SystemExit: %s\n" % (exc.code,))
    except BaseException as exc:
        ok = False
        if isinstance(exc, SyntaxError):
            err.write("".join(traceback.format_exception_only(type(exc), exc)))
        else:
            frames = [
                frame
                for frame in traceback.extract_tb(exc.__traceback__)
                if not frame.filename.replace("\\", "/").endswith("/runner.py")
                and frame.filename != "runner.py"
            ]
            err.write("Traceback (most recent call last):\n")
            err.write("".join(traceback.format_list(frames)))
            err.write("".join(traceback.format_exception_only(type(exc), exc)))
    finally:
        sys.stdout = old_stdout
        sys.stderr = old_stderr
        builtins.input = old_input

    return json.dumps(
        {
            "ok": ok,
            "stdout": out.getvalue(),
            "stderr": err.getvalue(),
            "turtle": _turtle._snapshot(),
        },
        ensure_ascii=False,
    )
