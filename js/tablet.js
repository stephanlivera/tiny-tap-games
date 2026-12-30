(function () {
  var script = document.currentScript;

  // How long a press-and-hold button must be held. The ring in css/app.css
  // (.hold-ring) fills over the same time.
  var HOLD_MS = 800;
  // How far a finger may slide off the button before the hold is called off.
  var SLIP = 36;

  document.addEventListener("contextmenu", function (event) {
    event.preventDefault();
  });

  // Dragging a link or picture around would cancel the tap.
  document.addEventListener("dragstart", function (event) {
    event.preventDefault();
  });

  document.addEventListener(
    "touchmove",
    function (event) {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    },
    { passive: false }
  );

  ["gesturestart", "gesturechange", "gestureend"].forEach(function (name) {
    document.addEventListener(name, function (event) {
      event.preventDefault();
    });
  });

  // Make a button work only when held, with a ring that fills meanwhile, so a
  // stray tap does nothing but wiggle. Keyboards and screen readers, which
  // cannot hold, still get a plain click.
  function hold(el, run) {
    var timer = 0;
    var pointer = null;
    var lastPointer = -Infinity;

    el.classList.add("hold-btn");
    el.insertAdjacentHTML(
      "beforeend",
      '<svg class="hold-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/></svg>'
    );

    function stop() {
      window.clearTimeout(timer);
      pointer = null;
      el.classList.remove("holding");
    }

    function letGo() {
      if (pointer === null) {
        return;
      }
      stop();
      el.classList.remove("not-yet");
      void el.offsetWidth;
      el.classList.add("not-yet");
    }

    el.addEventListener("pointerdown", function (event) {
      if (pointer !== null || event.button > 0) {
        return;
      }
      lastPointer = Date.now();
      pointer = event.pointerId;
      try {
        el.setPointerCapture(pointer);
      } catch (err) {}
      el.classList.remove("not-yet");
      el.classList.add("holding");
      timer = window.setTimeout(function () {
        stop();
        run();
      }, HOLD_MS);
    });

    el.addEventListener("pointermove", function (event) {
      if (event.pointerId !== pointer) {
        return;
      }
      var box = el.getBoundingClientRect();
      if (
        event.clientX < box.left - SLIP ||
        event.clientX > box.right + SLIP ||
        event.clientY < box.top - SLIP ||
        event.clientY > box.bottom + SLIP
      ) {
        letGo();
      }
    });

    ["pointerup", "pointercancel"].forEach(function (name) {
      el.addEventListener(name, function (event) {
        lastPointer = Date.now();
        if (event.pointerId === pointer) {
          letGo();
        }
      });
    });

    el.addEventListener("click", function (event) {
      event.preventDefault();
      // A click that no finger or mouse made: keyboard or assistive tech.
      if (event.detail === 0 || Date.now() - lastPointer > 1500) {
        run();
      }
    });

    // Links do not answer to Space by themselves.
    if (el.tagName === "A") {
      el.addEventListener("keydown", function (event) {
        if (event.key === " ") {
          event.preventDefault();
          run();
        }
      });
    }

    // Coming back with the Back button must not find it half held.
    window.addEventListener("pageshow", stop);
  }

  window.TinyTapHold = hold;

  // The Home button at the start of every game's top bar.
  document.querySelectorAll(".topbar > a").forEach(function (link) {
    link.title = "Hold to go home";
    hold(link, function () {
      window.location.href = link.href;
    });
  });

  // Cache the whole site for offline play. Needs HTTPS (or localhost).
  if ("serviceWorker" in navigator && /^https?:$/.test(window.location.protocol) && script) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register(new URL("../sw.js", script.src)).catch(function () {});
    });
  }
})();
