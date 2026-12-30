// Finger Paint: a big sheet of paper, six pots of paint and a few stamps.
// Nothing to finish and nothing to get wrong. Several fingers can paint at once.
(function () {
  const art = window.TinyTapArt;
  const fx = window.TinyTapFx;
  const voice = window.TinyTapVoice;

  // clip: the colour's voice clip, for those that have one.
  const POTS = [
    { name: "red", clip: "red", note: 523 },
    { name: "yellow", clip: "yellow", note: 659 },
    { name: "green", clip: "green", note: 784 },
    { name: "blue", clip: "blue", note: 880 },
    { name: "purple", clip: "purple", note: 1047 },
    { name: "pink", clip: "", note: 1175 },
  ];

  // Stamps with `tinted` come out in the chosen paint colour.
  const STAMPS = [
    { name: "star", tinted: true },
    { name: "heart", tinted: true },
    { name: "cat" },
    { name: "rabbit" },
    { name: "frog" },
  ];

  // Older tablets slow down on a full-resolution canvas, so cap it.
  const MAX_SCALE = 1.5;
  const MAX_PIXELS = 1600;

  const paper = document.getElementById("paper");
  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");
  const potsEl = document.getElementById("pots");
  const stampsEl = document.getElementById("stamps");
  const clearBtn = document.getElementById("clear");
  const sampleEl = document.getElementById("sample");
  const promptEl = document.getElementById("prompt");

  // The canvas is a square as long as the paper's longer side, centred behind
  // it. Turning the screen shows a different part, so no painting is lost.
  let side = 0;
  let pot = POTS[0];
  let stamp = null;
  const fingers = {};

  // ---------- Paper ----------

  function resize() {
    const next = Math.ceil(Math.max(paper.clientWidth, paper.clientHeight));
    if (next <= side) {
      return;
    }
    let old = null;
    if (side) {
      old = document.createElement("canvas");
      old.width = canvas.width;
      old.height = canvas.height;
      old.getContext("2d").drawImage(canvas, 0, 0);
    }
    const oldSide = side;
    side = next;
    const scale = Math.min(window.devicePixelRatio || 1, MAX_SCALE, MAX_PIXELS / side);
    canvas.width = Math.round(side * scale);
    canvas.height = canvas.width;
    canvas.style.width = side + "px";
    canvas.style.height = side + "px";
    // From here on, draw in CSS pixels.
    ctx.setTransform(canvas.width / side, 0, 0, canvas.width / side, 0, 0);
    if (old) {
      ctx.drawImage(old, (side - oldSide) / 2, (side - oldSide) / 2, oldSide, oldSide);
    }
  }

  function point(event) {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  // Sizes follow the visible paper, so a phone gets a brush that fits it.
  function shortSide() {
    return Math.min(paper.clientWidth, paper.clientHeight);
  }

  function brushSize() {
    return Math.max(28, Math.min(62, shortSide() * 0.09));
  }

  function stampSize() {
    return Math.max(84, Math.min(170, shortSide() * 0.28));
  }

  // ---------- Painting ----------

  function dot(at, finger) {
    ctx.fillStyle = finger.color;
    ctx.beginPath();
    ctx.arc(at.x, at.y, finger.size / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Curve through the midpoints between samples, so fast strokes stay smooth.
  function strokeTo(finger, at) {
    const middle = { x: (finger.last.x + at.x) / 2, y: (finger.last.y + at.y) / 2 };
    ctx.strokeStyle = finger.color;
    ctx.lineWidth = finger.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(finger.middle.x, finger.middle.y);
    ctx.quadraticCurveTo(finger.last.x, finger.last.y, middle.x, middle.y);
    ctx.stroke();
    finger.last = at;
    finger.middle = middle;
  }

  function stampArt(entry) {
    return art.get(entry.name, entry.tinted ? art.colors[pot.name] : undefined);
  }

  function press(finger, at) {
    art.draw(ctx, finger.markup, at.x, at.y, finger.size, Math.random() * 0.5 - 0.25);
    finger.last = at;
    voice.sfx("pop");
  }

  canvas.addEventListener("pointerdown", function (event) {
    if (event.button > 0) {
      return;
    }
    const at = point(event);
    const finger = { last: at, middle: at, color: art.colors[pot.name], size: brushSize(), markup: "" };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (err) {}
    fingers[event.pointerId] = finger;
    if (stamp) {
      finger.markup = stampArt(stamp);
      finger.size = stampSize();
      press(finger, at);
    } else {
      dot(at, finger);
    }
  });

  canvas.addEventListener("pointermove", function (event) {
    const finger = fingers[event.pointerId];
    if (!finger) {
      return;
    }
    if (finger.markup) {
      // Dragging a stamp leaves a trail of them.
      const at = point(event);
      if (Math.hypot(at.x - finger.last.x, at.y - finger.last.y) > finger.size * 0.95) {
        press(finger, at);
      }
      return;
    }
    // Browsers bundle fast movement into one event; unpack it where possible.
    const steps = event.getCoalescedEvents ? event.getCoalescedEvents() : [];
    (steps.length ? steps : [event]).forEach(function (step) {
      strokeTo(finger, point(step));
    });
  });

  ["pointerup", "pointercancel"].forEach(function (name) {
    canvas.addEventListener(name, function (event) {
      const finger = fingers[event.pointerId];
      delete fingers[event.pointerId];
      if (finger && !finger.markup) {
        // The curve stops at the last midpoint; finish it where the finger was.
        strokeTo(finger, finger.last);
      }
    });
  });

  // ---------- Pots and stamps ----------

  function refresh() {
    potsEl.querySelectorAll("button").forEach(function (button) {
      button.setAttribute("aria-pressed", String(!stamp && button.dataset.name === pot.name));
    });
    stampsEl.querySelectorAll("[data-name]").forEach(function (button) {
      const entry = STAMPS.filter(function (item) {
        return item.name === button.dataset.name;
      })[0];
      button.setAttribute("aria-pressed", String(entry === stamp));
      button.innerHTML = stampArt(entry);
    });
    sampleEl.innerHTML = stamp ? stampArt(stamp) : art.get("brush", art.colors[pot.name]);
    promptEl.textContent = stamp ? "Stamp!" : "Paint!";
  }

  function choosePot(entry, button) {
    pot = entry;
    stamp = null;
    refresh();
    fx.bump(button, "picked");
    fx.tones([entry.note], 0.09);
    // Without a clip the chime is enough, and the prompt has nothing to repeat.
    voice.say(entry.clip);
  }

  function chooseStamp(entry, button) {
    stamp = entry;
    refresh();
    fx.bump(button, "picked");
    fx.tones([659, 988], 0.07);
    voice.say(entry.name);
  }

  POTS.forEach(function (entry) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "paint-tool paint-pot";
    button.dataset.name = entry.name;
    button.setAttribute("aria-label", entry.name);
    button.style.setProperty("--paint", art.colors[entry.name]);
    fx.onTap(button, function () {
      choosePot(entry, button);
    });
    potsEl.appendChild(button);
  });

  STAMPS.forEach(function (entry) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "paint-tool paint-stamp";
    button.dataset.name = entry.name;
    button.setAttribute("aria-label", entry.name + " stamp");
    fx.onTap(button, function () {
      chooseStamp(entry, button);
    });
    stampsEl.insertBefore(button, clearBtn);
  });

  // Held like the Home button, so a stray tap never wipes a painting.
  window.TinyTapHold(clearBtn, function () {
    ctx.clearRect(0, 0, side, side);
    fx.bump(paper, "fresh-sheet");
    fx.tones([1047, 784, 523], 0.09);
  });

  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", resize);

  resize();
  refresh();
})();
