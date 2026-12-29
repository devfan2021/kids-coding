"""轻量 turtle 适配层：不在浏览器里启动 tkinter，只记录绘图指令供 Canvas 回放。"""
import math

MAX_OPS = 20000
_ops = []
_state = {}
_fill_points = None


def _default_state():
    return {
        "x": 0.0,
        "y": 0.0,
        "heading": 0.0,
        "down": True,
        "pensize": 1.0,
        "pencolor": "#000000",
        "fillcolor": "#000000",
        "visible": True,
        "speed": 0,
    }


def _reset_all():
    global _state, _fill_points
    _ops.clear()
    _state = _default_state()
    _fill_points = None


def _emit(item):
    if len(_ops) < MAX_OPS:
        _ops.append(item)


def _snapshot():
    return list(_ops)


def _norm_color(value):
    if isinstance(value, str):
        return value
    if isinstance(value, (tuple, list)) and len(value) == 3:
        r, g, b = (max(0, min(255, int(round(float(c))))) for c in value)
        return "#%02x%02x%02x" % (r, g, b)
    raise ValueError("unsupported color: %r" % (value,))


def _set_fill_point():
    if _fill_points is not None:
        point = [_state["x"], _state["y"]]
        if not _fill_points or _fill_points[-1] != point:
            _fill_points.append(point)


def _move_to(nx, ny):
    nx = float(nx)
    ny = float(ny)
    x = _state["x"]
    y = _state["y"]
    if _state["down"] and (nx != x or ny != y):
        _emit(
            {
                "op": "line",
                "x1": x,
                "y1": y,
                "x2": nx,
                "y2": ny,
                "color": _state["pencolor"],
                "width": _state["pensize"],
            }
        )
        _set_fill_point()
    _state["x"] = nx
    _state["y"] = ny


def forward(distance):
    rad = math.radians(_state["heading"])
    dist = float(distance)
    _move_to(
        _state["x"] + dist * math.cos(rad),
        _state["y"] + dist * math.sin(rad),
    )


fd = forward


def backward(distance):
    forward(-float(distance))


bk = backward
back = backward


def left(angle):
    _state["heading"] = (_state["heading"] + float(angle)) % 360.0


lt = left


def right(angle):
    _state["heading"] = (_state["heading"] - float(angle)) % 360.0


rt = right


def goto(x, y=None):
    if y is None:
        if isinstance(x, (tuple, list)) and len(x) >= 2:
            x, y = x[0], x[1]
        else:
            raise TypeError("goto() 需要 x 和 y")
    _move_to(x, y)


setpos = goto
setposition = goto


def setx(x):
    goto(x, _state["y"])


def sety(y):
    goto(_state["x"], y)


def setheading(angle):
    _state["heading"] = float(angle) % 360.0


seth = setheading


def home():
    goto(0.0, 0.0)
    setheading(0.0)


def penup():
    _state["down"] = False


pu = penup
up = penup


def pendown():
    _state["down"] = True
    _set_fill_point()


pd = pendown
down = pendown


def isdown():
    return bool(_state["down"])


def pensize(width=None):
    if width is None:
        return _state["pensize"]
    value = max(1.0, float(width))
    _state["pensize"] = value
    return value


width = pensize


def _parse_color_args(args):
    if len(args) == 1:
        return _norm_color(args[0])
    if len(args) == 3:
        return _norm_color(args)
    raise TypeError("颜色参数需要颜色名、RGB 元组或三个 0-255 整数")


def pencolor(*args):
    if not args:
        return _state["pencolor"]
    _state["pencolor"] = _parse_color_args(args)
    return _state["pencolor"]


def fillcolor(*args):
    if not args:
        return _state["fillcolor"]
    _state["fillcolor"] = _parse_color_args(args)
    return _state["fillcolor"]


def color(*args):
    global _state
    if not args:
        return (_state["pencolor"], _state["fillcolor"])
    if len(args) == 2:
        _state["pencolor"] = _norm_color(args[0])
        _state["fillcolor"] = _norm_color(args[1])
    else:
        c = _parse_color_args(args)
        _state["pencolor"] = c
        _state["fillcolor"] = c
    return (_state["pencolor"], _state["fillcolor"])


def begin_fill():
    global _fill_points
    _fill_points = [[_state["x"], _state["y"]]]


def end_fill():
    global _fill_points
    points = _fill_points
    _fill_points = None
    if points and len(points) >= 3:
        _emit(
            {
                "op": "fill",
                "color": _state["fillcolor"],
                "points": points,
            }
        )


def dot(size=None, *color_args):
    if size is None:
        diameter = max(_state["pensize"] + 4.0, 4.0)
    else:
        diameter = max(float(size), 1.0)
    dot_color = (
        _parse_color_args(color_args) if color_args else _state["pencolor"]
    )
    _emit(
        {
            "op": "dot",
            "x": _state["x"],
            "y": _state["y"],
            "size": diameter,
            "color": dot_color,
        }
    )


def circle(radius, extent=None, steps=None):
    radius = float(radius)
    if radius == 0:
        return
    if extent is None:
        extent = 360.0
    extent = float(extent)
    if extent == 0:
        return
    if steps is None:
        steps = max(8, int(abs(extent) / 360.0 * 120))
    else:
        steps = max(1, int(steps))

    sign = 1.0 if radius > 0 else -1.0
    r_abs = abs(radius)
    h = math.radians(_state["heading"])
    cx = _state["x"] + radius * (-math.sin(h))
    cy = _state["y"] + radius * math.cos(h)
    alpha0 = h - sign * math.pi / 2.0
    total = math.radians(extent) * sign
    for i in range(1, steps + 1):
        a = alpha0 + total * i / steps
        _move_to(cx + r_abs * math.cos(a), cy + r_abs * math.sin(a))
    _state["heading"] = (_state["heading"] + math.degrees(total)) % 360.0


def xcor():
    return _state["x"]


def ycor():
    return _state["y"]


def position():
    return (_state["x"], _state["y"])


pos = position


def heading():
    return _state["heading"]


def isvisible():
    return bool(_state["visible"])


def hideturtle():
    _state["visible"] = False


ht = hideturtle


def showturtle():
    _state["visible"] = True


st = showturtle


def speed(value=None):
    if value is None:
        return _state["speed"]
    _state["speed"] = value
    return value


def clear():
    _ops.clear()


def reset():
    _reset_all()


def done():
    return None


mainloop = done
exitonclick = done


def bgcolor(*args):
    return None


def title(*args):
    return None


def setup(*args, **kwargs):
    return None


def tracer(*args, **kwargs):
    return None


def update():
    return None


_turtle_methods = [
    "forward",
    "fd",
    "backward",
    "bk",
    "back",
    "left",
    "lt",
    "right",
    "rt",
    "goto",
    "setpos",
    "setposition",
    "setx",
    "sety",
    "setheading",
    "seth",
    "home",
    "penup",
    "pu",
    "up",
    "pendown",
    "pd",
    "down",
    "isdown",
    "pensize",
    "width",
    "pencolor",
    "fillcolor",
    "color",
    "begin_fill",
    "end_fill",
    "dot",
    "circle",
    "xcor",
    "ycor",
    "position",
    "pos",
    "heading",
    "isvisible",
    "hideturtle",
    "ht",
    "showturtle",
    "st",
    "speed",
    "clear",
    "reset",
    "done",
]


class Turtle:
    def __init__(self, *args, **kwargs):
        pass


def _bind_turtle(name):
    fn = globals()[name]

    def method(self, *args, **kwargs):
        return fn(*args, **kwargs)

    method.__name__ = name
    return method


for _name in _turtle_methods:
    setattr(Turtle, _name, _bind_turtle(_name))


class _Screen:
    def __getattr__(self, name):
        if name in globals():
            return globals()[name]
        return lambda *args, **kwargs: None


def Screen():
    return _Screen()


_reset_all()
