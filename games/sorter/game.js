// Shape Sorter: drag each shape from the tray into the hole it fits. Close is
// close enough. For littler hands (and keyboards), tapping a shape and then a
// hole works too. A shape in the wrong hole just says its name and goes back.
(function () {
  const art = window.TinyTapArt;
  const fx = window.TinyTapFx;
  const voice = window.TinyTapVoice;

  // Each id doubles as the voice clip. Shapes join the game at their level.
  const SHAPES = [
    { id: "circle", art: "circle", level: 1 },
    { id: "square", art: "square", level: 1 },
    { id: "triangle", art: "triangle", level: 1 },
    { id: "star", art: "shapeStar", level: 1 },
    { id: "heart", art: "heart", level: 1 },
    { id: "diamond", art: "diamond", level: 2 },
    { id: "oval", art: "oval", level: 3 },
    { id: "rectangle", art: "rectangle", level: 3 },
  ];
  const FILLS = ["red", "blue", "green", "purple", "orange", "teal", "pink"];
  const HOLE_FILL = "#8a5f38";

  // How many shapes to sort, by level.
  const LEVELS = [[3], [4], [5, 6]];

  // Distances, in shape-widths: how near the right hole pulls a shape in, how
  // squarely on a wrong hole beats that pull, and how near a wrong hole counts
  // as a try when the right one is far away.
  const PULL = 0.95;
  const WRONG = 0.45;
  const WRONG_FAR = 0.75;
  // Movement up to this is a tap with a wobbly finger, not a drag.
  const TAP_SLIP = 0.2;
  const SNAP_MS = 260;

  // Must match the padding and gap of .sorter-board and .sorter-field.
  const BOARD_PAD = 14;
  const GAP = 14;
  const MAX_SLOT = 200;

  const playfield = document.getElementById("playfield");
  const holesEl = document.getElementById("holes");
  const trayEl = document.getElementById("tray");
  const sampleEl = document.getElementById("sample");
  const promptEl = document.getElementById("prompt");
  const celebrateEl = document.getElementById("celebrate");
  const doneArt = document.getElementById("done-art");
  const card = fx.celebration(celebrateEl, startRound);

  let pieces = [];
  let holes = [];
  let selected = null;
  let finished = true;
  let slot = 100;
  let lastKey = "";
  // Timers from an old round check this before doing anything.
  let game = 0;

  function shuffle(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function later(ms, run) {
    const mine = game;
    window.setTimeout(function () {
      if (mine === game) {
        run();
      }
    }, ms);
  }

  // ---------- Layout ----------

  // Try the tray under and beside the board with every column count, and keep
  // whichever gives the biggest shapes.
  function layout() {
    const total = pieces.length;
    const style = window.getComputedStyle(playfield);
    const width = playfield.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = playfield.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const pad = BOARD_PAD * 2;
    let best = { size: 0, board: total, tray: total, beside: false };

    for (let board = 1; board <= total; board += 1) {
      for (let tray = 1; tray <= total; tray += 1) {
        const boardRows = Math.ceil(total / board);
        const trayRows = Math.ceil(total / tray);
        const under = Math.min(
          (width - pad) / board,
          width / tray,
          (height - pad - GAP) / (boardRows + trayRows)
        );
        const beside = Math.min(
          (width - pad - GAP) / (board + tray),
          (height - pad) / boardRows,
          height / trayRows
        );
        if (under > best.size) {
          best = { size: under, board: board, tray: tray, beside: false };
        }
        if (beside > best.size) {
          best = { size: beside, board: board, tray: tray, beside: true };
        }
      }
    }

    slot = Math.max(40, Math.min(MAX_SLOT, Math.floor(best.size)));
    playfield.style.setProperty("--slot", slot + "px");
    holesEl.style.setProperty("--cols", String(best.board));
    trayEl.style.setProperty("--cols", String(best.tray));
    playfield.classList.toggle("beside", best.beside);
  }

  function centre(el) {
    const box = el.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  function moveTo(piece, x, y) {
    piece.x = x;
    piece.y = y;
    piece.el.style.transform = x || y ? "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0)" : "";
  }

  // ---------- Prompt ----------

  // The prompt shows and says one shape: the one in hand, or the next to go.
  function feature(piece) {
    if (!piece) {
      return;
    }
    sampleEl.innerHTML = piece.art;
    promptEl.textContent = "Where does the " + piece.id + " go?";
    voice.cue(piece.id);
  }

  function waitingPieces() {
    return pieces.filter(function (piece) {
      return !piece.placed;
    });
  }

  function featured() {
    return selected || waitingPieces()[0] || null;
  }

  function select(piece) {
    selected = piece;
    pieces.forEach(function (other) {
      other.el.classList.toggle("selected", other === piece);
      if (!other.placed) {
        other.el.setAttribute("aria-pressed", String(other === piece));
      }
    });
    feature(featured());
  }

  // ---------- Placing ----------

  function holeFor(piece) {
    return holes.filter(function (hole) {
      return hole.id === piece.id;
    })[0];
  }

  function goHome(piece) {
    piece.el.classList.add("gliding");
    moveTo(piece, 0, 0);
    later(SNAP_MS + 40, function () {
      if (!piece.drag) {
        piece.el.classList.remove("gliding");
      }
    });
  }

  // No buzzer: a soft wobble, and the shape's own name.
  function wrong(piece) {
    goHome(piece);
    fx.bump(piece.body, "wobble");
    voice.word(piece.id);
  }

  function place(piece, hole) {
    piece.placed = true;
    select(null);
    piece.el.disabled = true;
    // Measure with no glide under way, so the spot is exact.
    piece.el.classList.remove("gliding");
    const from = centre(piece.el);
    const to = centre(hole.el);
    piece.el.classList.add("gliding");
    moveTo(piece, piece.x + to.x - from.x, piece.y + to.y - from.y);

    later(SNAP_MS, function () {
      piece.el.classList.add("placed");
      hole.filled = true;
      hole.el.innerHTML = piece.art;
      hole.el.classList.remove("near", "hint");
      hole.el.classList.add("filled");
      hole.el.setAttribute("aria-label", piece.id + ", done");
      fx.good(hole.el);
      voice.word(piece.id);
      if (!finished && holes.every(isFilled)) {
        finishRound();
      }
    });
  }

  function isFilled(hole) {
    return hole.filled;
  }

  function tryHole(piece, hole) {
    if (hole.id === piece.id) {
      place(piece, hole);
    } else {
      wrong(piece);
    }
  }

  // Where a dropped shape belongs: its own hole if near enough, a wrong hole
  // if it was put squarely on one, otherwise nowhere.
  function target(piece) {
    const at = centre(piece.el);
    const size = slot;
    const near = holes
      .filter(function (hole) {
        return !hole.filled;
      })
      .map(function (hole) {
        const to = centre(hole.el);
        return { hole: hole, far: Math.hypot(to.x - at.x, to.y - at.y) / size };
      })
      .sort(function (a, b) {
        return a.far - b.far;
      });
    if (near.length && near[0].hole.id !== piece.id && near[0].far < WRONG) {
      return near[0].hole;
    }
    const own = near.filter(function (entry) {
      return entry.hole.id === piece.id;
    })[0];
    if (own && own.far < PULL) {
      return own.hole;
    }
    return near.length && near[0].far < WRONG_FAR ? near[0].hole : null;
  }

  // ---------- Dragging ----------

  function light(hole) {
    holes.forEach(function (other) {
      other.el.classList.toggle("near", other === hole);
    });
  }

  function onDown(piece, event) {
    if (finished || piece.placed || piece.drag || event.button > 0) {
      return;
    }
    piece.el.classList.remove("gliding");
    piece.drag = {
      id: event.pointerId,
      // Pick it up from wherever it is, even halfway home.
      dx: piece.x - event.clientX,
      dy: piece.y - event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    try {
      piece.el.setPointerCapture(event.pointerId);
    } catch (err) {}
    piece.el.classList.add("dragging");
  }

  function onMove(piece, event) {
    const drag = piece.drag;
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > slot * TAP_SLIP) {
      drag.moved = true;
      if (selected !== piece) {
        select(null);
      }
      feature(piece);
    }
    moveTo(piece, event.clientX + drag.dx, event.clientY + drag.dy);
    if (drag.moved) {
      const hole = target(piece);
      light(hole && hole.id === piece.id ? hole : null);
    }
  }

  function onUp(piece, event) {
    const drag = piece.drag;
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    piece.drag = null;
    piece.el.classList.remove("dragging");
    light(null);
    if (event.type === "pointercancel") {
      goHome(piece);
      return;
    }
    if (!drag.moved) {
      goHome(piece);
      pick(piece);
      return;
    }
    const hole = target(piece);
    if (hole) {
      tryHole(piece, hole);
    } else {
      goHome(piece);
    }
  }

  // Tap a shape to pick it, and tap it again to put it down.
  function pick(piece) {
    if (finished || piece.placed) {
      return;
    }
    select(selected === piece ? null : piece);
    if (selected) {
      fx.tones([659], 0.09);
      voice.say(piece.id);
    }
  }

  function tapHole(hole) {
    if (finished) {
      return;
    }
    if (hole.filled) {
      fx.bump(hole.el, "bump");
      voice.word(hole.id);
      return;
    }
    if (selected) {
      tryHole(selected, hole);
      return;
    }
    // Nothing picked yet: say the hole's shape and wiggle the piece that fits.
    voice.word(hole.id);
    pieces.forEach(function (piece) {
      if (piece.id === hole.id && !piece.placed) {
        fx.bump(piece.body, "wobble");
      }
    });
  }

  // ---------- Rounds ----------

  function buildHole(shape) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "sorter-hole";
    el.dataset.shape = shape.id;
    el.setAttribute("aria-label", shape.id + " hole");
    el.innerHTML = art.get(shape.art, HOLE_FILL);
    const hole = { el: el, id: shape.id, filled: false };
    fx.onTap(el, function () {
      tapHole(hole);
    });
    holesEl.appendChild(el);
    return hole;
  }

  function buildPiece(shape, fill) {
    const el = document.createElement("button");
    const body = document.createElement("span");
    const piece = {
      el: el,
      body: body,
      id: shape.id,
      art: art.get(shape.art, art.colors[fill]),
      x: 0,
      y: 0,
      placed: false,
      drag: null,
    };
    el.type = "button";
    el.className = "sorter-piece";
    el.dataset.shape = shape.id;
    el.setAttribute("aria-label", shape.id);
    el.setAttribute("aria-pressed", "false");
    body.className = "sorter-body";
    body.innerHTML = piece.art;
    fx.arrive(body, "arriving");
    el.appendChild(body);

    el.addEventListener("pointerdown", function (event) {
      onDown(piece, event);
    });
    el.addEventListener("pointermove", function (event) {
      onMove(piece, event);
    });
    ["pointerup", "pointercancel"].forEach(function (name) {
      el.addEventListener(name, function (event) {
        onUp(piece, event);
      });
    });
    // Clicks made by a keyboard or a screen reader.
    el.addEventListener("click", function (event) {
      if (event.detail === 0) {
        pick(piece);
      }
    });
    trayEl.appendChild(el);
    return piece;
  }

  function startRound() {
    game += 1;
    const level = Math.min(fx.level(), LEVELS.length);
    const counts = LEVELS[level - 1];
    const count = counts[Math.floor(Math.random() * counts.length)];
    const pool = SHAPES.filter(function (shape) {
      return shape.level <= level;
    });
    // Not the same set of shapes twice running.
    let chosen;
    let key;
    do {
      chosen = shuffle(pool).slice(0, count);
      key = chosen
        .map(function (shape) {
          return shape.id;
        })
        .sort()
        .join(" ");
    } while (key === lastKey);
    lastKey = key;

    celebrateEl.classList.remove("show");
    holesEl.replaceChildren();
    trayEl.replaceChildren();
    const fills = shuffle(FILLS);
    holes = shuffle(chosen).map(buildHole);
    pieces = chosen.map(function (shape, index) {
      return buildPiece(shape, fills[index]);
    });
    selected = null;
    finished = false;
    layout();
    feature(pieces[0]);
    voice.say(pieces[0].id);
  }

  function finishRound() {
    finished = true;
    doneArt.innerHTML = pieces
      .map(function (piece) {
        return piece.art;
      })
      .join("");
    // Leave time to hear the last shape's name.
    later(1100, function () {
      voice.word("well-done");
      card.show(playfield);
    });
  }

  // Turning the screen moves everything, so put any shape in hand back first.
  function onResize() {
    pieces.forEach(function (piece) {
      if (piece.placed) {
        return;
      }
      piece.drag = null;
      piece.el.classList.remove("dragging", "gliding");
      moveTo(piece, 0, 0);
    });
    light(null);
    layout();
  }

  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);

  // Stuck: wiggle the shape the prompt is naming, and its hole.
  fx.hint(function () {
    const piece = featured();
    if (!piece || pieces.some(isHeld)) {
      return [];
    }
    return [piece.el, holeFor(piece).el];
  });

  function isHeld(piece) {
    return !!piece.drag;
  }

  startRound();
})();
