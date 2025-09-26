const STORAGE_KEY = 'movie_reviews_v1';
const OMDB_KEY = 'a8538c99'; // 🔑 Replace this with your real key
const OMDB_URL = 'https://www.omdbapi.com/';

const movieForm = document.getElementById('movie-form');
const titleInput = document.getElementById('movie-title');
const yearInput = document.getElementById('movie-year');
const posterInput = document.getElementById('movie-poster');
const moviesList = document.getElementById('movies-list');
const movieTpl = document.getElementById('movie-template');
const searchInput = document.getElementById('search');
const sortSelect = document.getElementById('sort');
const clearBtn = document.getElementById('clear-storage');

let movies = loadData();
let searchTimeout = null;
let suggestionsBox;

// Helpers
function uid(prefix='id'){ return prefix + '_' + Math.random().toString(36).slice(2,9); }
function saveData(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(movies)); }
function loadData(){ try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch(e){ return []; } }
function avgRating(reviews){ return reviews && reviews.length ? +(reviews.reduce((s,r)=>s+r.rating,0)/reviews.length).toFixed(2) : 0; }
function escapeHTML(s){ return String(s).replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
function timeAgo(ts){ const s = Math.floor((Date.now() - ts)/1000); if(s<60) return `${s}s`; if(s<3600) return `${Math.floor(s/60)}m`; if(s<86400) return `${Math.floor(s/3600)}h`; return `${Math.floor(s/86400)}d`; }

function placeholderPoster(title){
  const initials = (title || 'M').split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='360'>
    <rect width='100%' height='100%' fill='#eef6ff'/>
    <text x='50%' y='50%' font-size='64' font-family='Arial' dominant-baseline='middle' text-anchor='middle' fill='#6b7280'>${escapeHTML(initials)}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}

// Render Movies
function render() {
  const q = (searchInput.value || '').toLowerCase().trim();
  const sortBy = sortSelect.value;
  let list = movies.slice();

  if(q) list = list.filter(m => m.title.toLowerCase().includes(q) || (m.year && String(m.year).includes(q)));
  if(sortBy === 'rating-desc') list.sort((a,b)=>avgRating(b.reviews)-avgRating(a.reviews));
  else if(sortBy === 'rating-asc') list.sort((a,b)=>avgRating(a.reviews)-avgRating(b.reviews));
  else if(sortBy === 'title') list.sort((a,b)=>a.title.localeCompare(b.title));
  else list.sort((a,b)=>b.createdAt - a.createdAt);

  moviesList.innerHTML = '';
  if(list.length === 0) {
    moviesList.innerHTML = '<div class="card muted">No movies yet — add one above.</div>';
    return;
  }

  list.forEach(m => renderMovieCard(m));
}

function renderMovieCard(m) {
  const node = movieTpl.content.cloneNode(true);
  const article = node.querySelector('.movie');
  const poster = node.querySelector('.poster');
  const titleEl = node.querySelector('.title');
  const subEl = node.querySelector('.sub');
  const avgEl = node.querySelector('.avg-rating');
  const reviewText = node.querySelector('.review-text');
  const starsWrap = node.querySelector('.stars');
  const addBtn = node.querySelector('.add-review');
  const reviewsList = node.querySelector('.reviews-list');

  poster.src = m.poster || placeholderPoster(m.title);
  poster.onerror = ()=>{ poster.src = placeholderPoster(m.title); };
  titleEl.textContent = m.title;
  subEl.textContent = m.year ? `Year • ${m.year}` : 'No year';
  const avg = avgRating(m.reviews);
  avgEl.textContent = avg ? `★ ${avg} (${m.reviews.length})` : 'No ratings yet';

  // star picker
  let selected = 5;
  function renderStars() {
    starsWrap.innerHTML = '';
    for(let i=1;i<=5;i++){
      const s = document.createElement('span');
      s.className = 'star' + (i<=selected ? ' filled' : '');
      s.innerHTML = i<=selected ? '★' : '☆';
      s.addEventListener('click', ()=>{ selected = i; renderStars(); });
      starsWrap.appendChild(s);
    }
  }
  renderStars();

  addBtn.addEventListener('click', ()=>{
    const text = reviewText.value.trim();
    const rating = selected;
    if(!rating) return alert('Please select rating');
    const review = { id: uid('r'), rating, text, createdAt: Date.now() };
    m.reviews.unshift(review);
    saveData();
    render();
  });

  // render reviews
  reviewsList.innerHTML = '';
  if(m.reviews.length){
    m.reviews.forEach(r=>{
      const rnode = document.createElement('div');
      rnode.className = 'review';
      rnode.innerHTML = `
        <div class="meta">
          <div><strong>★ ${r.rating}</strong> <span class="muted">• ${timeAgo(r.createdAt)}</span></div>
          <div class="review-actions">
            <button class="btn ghost edit">Edit</button>
            <button class="btn ghost delete">Delete</button>
          </div>
        </div>
        <div class="text">${escapeHTML(r.text || '<em>No text</em>')}</div>
      `;
      rnode.querySelector('.delete').addEventListener('click', ()=>{
        if(!confirm('Delete this review?')) return;
        m.reviews = m.reviews.filter(x=>x.id!==r.id);
        saveData(); render();
      });
      rnode.querySelector('.edit').addEventListener('click', ()=>{
        const newText = prompt('Edit review text:', r.text);
        if(newText===null) return;
        const newRatingStr = prompt('Edit rating (1-5):', r.rating);
        const nr = Number(newRatingStr);
        if(!isNaN(nr) && nr>=1 && nr<=5) r.rating = nr;
        r.text = newText.trim();
        r.createdAt = Date.now();
        saveData(); render();
      });
      reviewsList.appendChild(rnode);
    });
  } else reviewsList.innerHTML = `<div class="muted small">No reviews yet — be the first!</div>`;

  article.addEventListener('contextmenu', e=>{
    e.preventDefault();
    if(confirm(`Delete movie "${m.title}" and all reviews?`)){
      movies = movies.filter(x=>x.id!==m.id);
      saveData(); render();
    }
  });

  moviesList.appendChild(node);
}

// --- OMDb Search Auto-fill ---
titleInput.addEventListener('input', ()=>{
  if(searchTimeout) clearTimeout(searchTimeout);
  const q = titleInput.value.trim();
  if(q.length < 3) { removeSuggestions(); return; }
  searchTimeout = setTimeout(()=> fetchOMDbSearch(q), 400);
});

async function fetchOMDbSearch(query){
  try {
    const res = await fetch(`${OMDB_URL}?s=${encodeURIComponent(query)}&apikey=${OMDB_KEY}`);
    const data = await res.json();
    if(data.Response === "True") showSuggestions(data.Search);
    else removeSuggestions();
  } catch(err) {
    console.warn("OMDb fetch failed:", err);
  }
}

function showSuggestions(results){
  removeSuggestions();
  suggestionsBox = document.createElement('div');
  suggestionsBox.className = 'card suggestions';
  results.forEach(r=>{
    const item = document.createElement('div');
    item.className = 'suggestion-item';
    item.innerHTML = `<img src="${r.Poster!=="N/A"?r.Poster:placeholderPoster(r.Title)}" />
                      <span>${r.Title} (${r.Year})</span>`;
    item.addEventListener('click', ()=>{
      titleInput.value = r.Title;
      yearInput.value = r.Year;
      posterInput.value = r.Poster !== "N/A" ? r.Poster : '';
      removeSuggestions();
    });
    suggestionsBox.appendChild(item);
  });
  titleInput.parentNode.appendChild(suggestionsBox);
}

function removeSuggestions(){
  if(suggestionsBox) { suggestionsBox.remove(); suggestionsBox=null; }
}

// Events
movieForm.addEventListener('submit', e=>{
  e.preventDefault();
  const title = titleInput.value.trim();
  if(!title) return alert('Enter movie title');
  movies.unshift({ id: uid('m'), title, year: yearInput.value || null, poster: posterInput.value.trim(), createdAt: Date.now(), reviews: [] });
  saveData(); movieForm.reset(); render();
});

searchInput.addEventListener('input', render);
sortSelect.addEventListener('change', render);
clearBtn.addEventListener('click', ()=>{
  if(confirm('Clear ALL movies & reviews?')) { movies=[]; saveData(); render(); }
});

render();
