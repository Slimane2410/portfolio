// The posters and native controls are the no-script version of each player.
const films = document.querySelectorAll("[data-film]");
const videos = document.querySelectorAll("[data-film] video");

const visibility = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting && !target.webkitDisplayingFullscreen && document.fullscreenElement !== target) {
      target.pause();
    }
  }
});

for (const film of films) {
  const video = film.querySelector("video");
  const play = film.querySelector(".tb-play");
  const chapters = film.querySelector(".tb-chapters");
  const buttons = [...film.querySelectorAll("[data-seek]")];
  visibility.observe(video);

  video.controls = false;
  play.hidden = false;
  if (chapters) chapters.hidden = false;

  function start(time) {
    video.controls = true;
    if (document.activeElement === play) video.focus({ preventScroll: true });
    play.hidden = true;

    if (time !== undefined) {
      // A cold player has no seekable timeline until metadata arrives.
      const seek = () => { video.currentTime = time; };
      if (video.readyState) seek();
      else video.addEventListener("loadedmetadata", seek, { once: true });
      const rect = video.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > innerHeight) video.scrollIntoView({ block: "center" });
    }
    video.play().catch(() => {
      // Keep native controls available if playback is blocked.
      video.controls = true;
    });
  }

  play.addEventListener("click", () => start());
  for (const button of buttons) {
    button.addEventListener("click", () => start(Number(button.dataset.seek)));
  }

  video.addEventListener("play", () => {
    for (const other of videos) {
      if (video !== other) other.pause();
    }
  });

  if (chapters) {
    video.addEventListener("timeupdate", () => {
      const current = buttons.filter(button => video.currentTime >= Number(button.dataset.seek)).pop();
      for (const button of buttons) {
        if (button === current) button.setAttribute("aria-current", "time");
        else button.removeAttribute("aria-current");
      }
    });
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) videos.forEach(video => video.pause());
});

for (const link of document.querySelectorAll(".tb-zoom")) {
  link.addEventListener("click", event => {
    if (!window.openLightbox || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    link.focus({ preventScroll: true });
    window.openLightbox({ src: link.href, alt: link.querySelector("img").alt });
  });
}
