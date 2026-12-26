// Load the film only when it is close to the screen, so the page opens fast.
const film = document.querySelector('.watch video');
if (film && 'IntersectionObserver' in window) new IntersectionObserver((seen, eye) => { if (seen.some(s => s.isIntersecting)) { film.preload = 'metadata'; eye.disconnect(); } }, { rootMargin: '400px' }).observe(film);
