// Runs before first paint so night mode never flashes white.
(function () { var m; try { m = localStorage.getItem('mode'); } catch (e) {} document.documentElement.dataset.mode = m || 'day'; })();
