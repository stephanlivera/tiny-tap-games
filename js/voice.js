(function (root) {
  var BASE = "../../assets/voice/";
  var SFX = "../../assets/sfx/";
  var KEY = "tiny-tap-mute";
  // Longest a clip may hold up whatever is waiting for it (see whenQuiet).
  var CLIP_LIMIT = 4000;
  var GESTURES = ["pointerdown", "pointerup", "touchend", "click", "keydown"];
  var player = new Audio();
  var muted = false;
  // True only once a clip has really played. Until then every tap tries again.
  var unlocked = false;
  var current = null;
  var pending = null;

  // One number per clip started, so late replies from an old one are ignored.
  var clip = 0;
  var starting = false;
  var speaking = false;
  var clipTimer = 0;
  var waiting = [];
  var repeatTimer = 0;

  // Several players for the pop sound, so quick pops can overlap.
  var shots = [];
  var nextShot = 0;
  var shotsReady = false;

  try {
    muted = root.localStorage.getItem(KEY) === "1";
  } catch (err) {}

  function clipOver() {
    speaking = false;
    root.clearTimeout(clipTimer);
    var ready = waiting;
    waiting = [];
    ready.forEach(function (run) {
      run();
    });
  }

  function track(result, mine) {
    if (!result || !result.then) {
      starting = false;
      heard();
      return;
    }
    result.then(
      function () {
        if (mine === clip) {
          starting = false;
        }
        heard();
      },
      function () {
        // Autoplay blocked until a tap (usual on iPad), or a newer clip took over.
        if (mine === clip) {
          starting = false;
          clipOver();
        }
      }
    );
  }

  function start(id) {
    clip += 1;
    starting = true;
    speaking = true;
    root.clearTimeout(clipTimer);
    clipTimer = root.setTimeout(clipOver, CLIP_LIMIT);
    try {
      player.pause();
    } catch (err) {}
    player.src = BASE + id + ".mp3";
    track(player.play(), clip);
  }

  function hush() {
    root.clearTimeout(repeatTimer);
  }

  function play(id) {
    hush();
    // A new clip replaces the old one, along with anything that waited for it.
    waiting = [];
    if (!id) {
      return;
    }
    pending = id;
    if (!muted) {
      start(id);
    }
  }

  player.addEventListener("ended", function () {
    if (player.ended) {
      clipOver();
    }
  });

  // Run something once the current clip has finished, or now if nothing is playing.
  function whenQuiet(run) {
    if (speaking && !muted) {
      waiting.push(run);
    } else {
      run();
    }
  }

  function say(id) {
    current = id;
    play(id);
    var tag = document.querySelector(".prompt");
    if (tag) {
      tag.classList.remove("say");
      void tag.offsetWidth;
      tag.classList.add("say");
    }
  }

  function syncButtons() {
    document.querySelectorAll("[data-sound-toggle]").forEach(function (btn) {
      btn.classList.toggle("is-muted", muted);
      btn.setAttribute("aria-pressed", muted ? "true" : "false");
      btn.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
    });
  }

  function setMuted(next) {
    muted = !!next;
    try {
      root.localStorage.setItem(KEY, muted ? "1" : "0");
    } catch (err) {}
    if (muted) {
      hush();
      try {
        player.pause();
      } catch (err) {}
      clipOver();
    } else if (current) {
      play(current);
    }
    syncButtons();
  }

  // ---------- Unlocking sound ----------
  // iPad only allows sound from some touch events, and which ones varies. Keep
  // trying on each of them until a clip really plays, then stop listening.

  function onGesture(event) {
    if (event.type !== "pointerdown") {
      loadShots();
    }
    if (unlocked || muted || !pending) {
      return;
    }
    // These two play the prompt themselves.
    if (event.target && event.target.closest && event.target.closest("[data-sound-toggle], .prompt")) {
      return;
    }
    if (starting) {
      // Already on its way: ask again inside this gesture without restarting it.
      track(player.play(), clip);
    } else {
      start(pending);
    }
  }

  function heard() {
    if (unlocked) {
      return;
    }
    unlocked = true;
    GESTURES.forEach(function (name) {
      document.removeEventListener(name, onGesture, true);
    });
  }

  GESTURES.forEach(function (name) {
    document.addEventListener(name, onGesture, true);
  });

  // Loading the pop players inside a gesture lets iPad play them later from
  // pointerdown, where a brand new player would be blocked.
  function loadShots() {
    if (shotsReady) {
      return;
    }
    shotsReady = true;
    shots.forEach(function (shot) {
      if (shot.paused) {
        shot.load();
      }
    });
  }

  function makeShots(id) {
    for (var i = 0; i < 5; i += 1) {
      var shot = new Audio(SFX + id + ".mp3");
      shot.preload = "auto";
      shots.push(shot);
    }
  }

  root.TinyTapVoice = {
    // Speak an instruction, and remember it as the prompt to repeat.
    say: say,
    // Speak a word without changing the prompt.
    word: play,
    // Change what the prompt repeats, without speaking. "" for nothing.
    cue: function (id) {
      current = id;
    },
    // A wrong tap: name what was tapped, pause, then repeat the prompt.
    // Any newer clip, or hush(), cancels the repeat.
    nameThenPrompt: function (id) {
      play(id);
      whenQuiet(function () {
        hush();
        repeatTimer = root.setTimeout(function () {
          if (current) {
            say(current);
          }
        }, 600);
      });
    },
    // Call off a prompt that was about to be repeated.
    hush: hush,
    whenQuiet: whenQuiet,
    speaking: function () {
      return speaking && !muted;
    },
    muted: function () {
      return muted;
    },
    replay: function () {
      if (current) {
        play(current);
      }
    },
    sfx: function (id) {
      if (muted || !id) {
        return;
      }
      if (!shots.length) {
        makeShots(id);
      }
      var shot = shots[nextShot];
      nextShot = (nextShot + 1) % shots.length;
      try {
        shot.currentTime = 0;
      } catch (err) {}
      shot.playbackRate = 0.94 + Math.random() * 0.12;
      var result = shot.play();
      if (result && result.then) {
        result.catch(function () {});
      }
    },
    ready: function () {
      syncButtons();
      makeShots("pop");
      var prompt = document.querySelector(".prompt");
      if (prompt) {
        prompt.title = "Hear it again";
        // A real button, so Enter and Space arrive here as clicks too.
        prompt.addEventListener("click", function () {
          if (current) {
            play(current);
          }
        });
      }
      document.querySelectorAll("[data-sound-toggle]").forEach(function (btn) {
        var lastToggle = 0;
        function onToggle(event) {
          event.preventDefault();
          event.stopPropagation();
          var now = Date.now();
          if (now - lastToggle < 400) {
            return;
          }
          lastToggle = now;
          setMuted(!muted);
        }
        btn.addEventListener("pointerup", onToggle);
        btn.addEventListener("click", onToggle);
      });
    },
  };
})(window);

window.TinyTapVoice.ready();
