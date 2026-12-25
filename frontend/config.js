// Address of the multiplayer server, used when the game page is hosted somewhere else, such as GitHub Pages.
// When backend/server.js serves the page itself (on Render, or on your own computer) it stays empty and the page's own address is used.
window.DREADOATH_SERVER = /\.github\.io$/.test(location.hostname) ? 'wss://dreadoath.onrender.com' : '';
