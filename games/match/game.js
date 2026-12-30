(function () {
  const ART = window.TinyTapArt;

  // Each id doubles as the voice clip spoken when the pair is found.
  const PAIRS = ["cat", "dog", "owl", "star", "frog", "mouse", "rabbit"].map(function (id) {
    return {
      id: id,
      name: id,
      art: function () {
        return ART.get(id);
      },
    };
  });

  // Pairs on the table, by level.
  const LEVELS = [2, 3, 4];
  // How long two cards that do not match stay up to be looked at.
  const LOOK_MS = 1500;

  const gridEl = document.getElementById("grid");
  const promptEl = document.getElementById("prompt");
  const sampleEl = document.getElementById("sample");
  const celebrateEl = document.getElementById("celebrate");
  const doneArt = document.getElementById("done-art");
  const doneCaption = document.getElementById("done-caption");
  const card = window.TinyTapFx.celebration(celebrateEl, startRound);
  const playfield = document.getElementById("playfield");

  let pairCount = LEVELS[0];
  let cards = [];
  let flipped = [];
  let matchedCount = 0;
  let closeTimer = 0;
  let finished = false;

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

  function backFace() {
    return '<span class="match-face match-back" aria-hidden="true">' + ART.get("cardBack") + "</span>";
  }

  function frontFace(pair) {
    return (
      '<span class="match-face match-front" aria-hidden="true">' +
      pair.art() +
      "</span>"
    );
  }

  // Pick the column count that gives the biggest cards for this screen.
  function layout() {
    const style = window.getComputedStyle(playfield);
    const width = playfield.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = playfield.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const total = pairCount * 2;
    let best = { cols: 4, rows: 2, size: 0 };
    for (let cols = 2; cols <= total; cols += 1) {
      const rows = Math.ceil(total / cols);
      if (cols * rows - total >= cols) {
        continue;
      }
      const size = Math.min(width / cols, height / rows);
      if (size > best.size) {
        best = { cols: cols, rows: rows, size: size };
      }
    }
    gridEl.style.setProperty("--cols", String(best.cols));
    gridEl.style.setProperty("--rows", String(best.rows));
  }

  function updatePrompt() {
    const left = pairCount - matchedCount;
    if (left <= 0) {
      promptEl.textContent = "All matched!";
      return;
    }
    if (flipped.length === 1) {
      promptEl.textContent = "Find the match";
      return;
    }
    promptEl.textContent = left === pairCount ? "Find the pairs" : "Keep going";
  }

  function startRound() {
    const level = window.TinyTapFx ? Math.min(window.TinyTapFx.level(), LEVELS.length) : 1;
    pairCount = LEVELS[level - 1];
    const chosen = shuffle(PAIRS).slice(0, pairCount);
    const deck = [];
    chosen.forEach(function (pair) {
      deck.push(pair);
      deck.push(pair);
    });
    cards = shuffle(deck);
    flipped = [];
    matchedCount = 0;
    window.clearTimeout(closeTimer);
    finished = false;
    celebrateEl.classList.remove("show");
    playfield.dataset.count = String(pairCount * 2);
    gridEl.replaceChildren();
    layout();
    updatePrompt();
    sampleEl.innerHTML = ART.get("pairs");
    if (window.TinyTapVoice) {
      window.TinyTapVoice.say("find-the-pairs");
    }

    cards.forEach(function (pair, index) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "match-card";
      button.dataset.id = pair.id;
      button.dataset.index = String(index);
      button.setAttribute("aria-label", "Hidden card");
      button.innerHTML = frontFace(pair) + backFace();
      window.TinyTapFx.onTap(button, onTap);
      gridEl.appendChild(button);
    });
  }

  // Turn two cards that did not match face down again.
  function closeMismatch() {
    window.clearTimeout(closeTimer);
    flipped.forEach(function (tile) {
      tile.classList.remove("flipped");
      tile.setAttribute("aria-label", "Hidden card");
    });
    flipped = [];
    updatePrompt();
  }

  function onTap(event) {
    const tile = event.currentTarget;
    if (finished || tile.classList.contains("flipped") || tile.classList.contains("matched")) {
      return;
    }
    // Already on to the next card: no need to wait for the old two.
    if (flipped.length >= 2) {
      closeMismatch();
    }

    tile.classList.add("flipped");
    tile.setAttribute("aria-label", tile.dataset.id);
    flipped.push(tile);
    updatePrompt();

    if (flipped.length < 2) {
      return;
    }

    const first = flipped[0];
    const second = flipped[1];

    if (first.dataset.id === second.dataset.id) {
      first.classList.add("matched");
      second.classList.add("matched");
      if (window.TinyTapFx) {
        // One chime for the pair, a sparkle on each card.
        window.TinyTapFx.good(first);
        window.TinyTapFx.sparkle(second);
      }
      matchedCount += 1;
      flipped = [];
      updatePrompt();
      if (window.TinyTapVoice) {
        window.TinyTapVoice.word(first.dataset.id);
      }
      if (matchedCount >= pairCount) {
        finishRound();
      }
      return;
    }

    closeTimer = window.setTimeout(closeMismatch, LOOK_MS);
  }

  function finishRound() {
    finished = true;
    const shown = [];
    const seen = {};
    cards.forEach(function (pair) {
      if (!seen[pair.id]) {
        seen[pair.id] = true;
        shown.push(pair);
      }
    });
    doneArt.innerHTML = shown
      .map(function (pair) {
        return pair.art();
      })
      .join("");
    doneCaption.textContent = "You found all the pairs";
    window.setTimeout(function () {
      if (window.TinyTapVoice) {
        window.TinyTapVoice.word("well-done");
      }
      card.show(playfield);
    }, 900);
  }

  window.addEventListener("resize", layout);

  if (window.TinyTapFx) {
    // With one card up, wiggle its partner; otherwise just say the prompt again.
    window.TinyTapFx.hint(function () {
      if (flipped.length !== 1) {
        return [];
      }
      return Array.prototype.slice.call(
        gridEl.querySelectorAll('.match-card[data-id="' + flipped[0].dataset.id + '"]:not(.flipped)')
      );
    });
  }

  startRound();
})();
