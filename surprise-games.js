(() => {
  // Clues can be personalized here without changing the grid.
  const words = [
    ["SPIDERMAN", -15, -4, 0, "The superhero who swings on webs."],
    ["PITTSBURGH", -15, -3, 1, "The Steel City."],
    ["STEELERS", -12, -4, 0, "Pittsburgh's football team."],
    ["JEREMIAHS", -8, -5, 0, "Emma's favorite ice cream shop."],
    ["ICECREAM", -8, 0, 1, "A favorite frozen treat."],
    ["TATTOOS", -2, -1, 0, "Permanent designs on your skin."],
    ["VOLLEYBALL", -10, -9, 0, "Emma's sport."],
    ["CRACKER", -4, -6, 0, "The cookie nickname Dom sometimes calls Emma."],
    ["BATMAN", -5, -4, 1, "Gotham City's Dark Knight."],
    ["RUSSIA", -5, 5, 1, "The country Dom is from."],
    ["AMALFI", -13, -7, 1, "A beautiful Italian coastal destination."],
    ["BESO", -5, 3, 1, "The Spanish word for kiss."],
    ["GYM", -2, -6, 0, "Where Dom goes to work out."],
    ["BEACH", -13, -9, 0, "Sand, sun, and volleyball."],
    ["CATS", 0, 4, 0, "Dom has three of these."],
    ["SPAIN", 0, -8, 0, "Emma's home country."],
    ["RATI", -8, -10, 0, "Emma's nickname for Dom."]
  ];
  const key = 'chapter-one.crossword.personal.v2';
  const grid = document.getElementById('crossword-grid');
  const status = document.getElementById('crossword-status');
  const cells = new Map();
  let crosswordStorage;
  let saved = {};
  if (typeof createProgressSync !== 'function') {
    try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* Default to a blank grid. */ }
  }
  words.forEach((w, wi) => { for (let i=0;i<w[0].length;i++) { const r=w[1]+15+i*w[3], c=w[2]+10+i*(1-w[3]), k=`${r},${c}`; if (!cells.has(k)) cells.set(k,{r,c,answer:w[0][i],members:[]}); cells.get(k).members.push(wi); } });
  const starts = [...new Set(words.map(w => `${w[1]+15},${w[2]+10}`))].sort((a,b) => { const [ar,ac]=a.split(',').map(Number), [br,bc]=b.split(',').map(Number); return ar-br || ac-bc; });
  words.forEach(w => w.number=starts.indexOf(`${w[1]+15},${w[2]+10}`)+1);
  let active=0, selected=null;
  const save = () => { try { const data={}; cells.forEach((cell,k) => { if(cell.input.value) data[k]=cell.input.value; }); (crosswordStorage || localStorage).setItem(key,JSON.stringify(data)); } catch (_) { status.textContent='Progress could not be saved in this browser.'; } };
  const select = (cell, toggle=false) => { if(toggle && selected===cell && cell.members.length>1) active=cell.members.find(i=>i!==active); else if(!cell.members.includes(active)) active=cell.members[0]; selected=cell; cells.forEach(c=>c.input.classList.toggle('active-word',c.members.includes(active))); document.querySelectorAll('.clue-button').forEach(b=>b.classList.toggle('active-clue',Number(b.dataset.word)===active)); };
  const complete = () => { if ([...cells.values()].every(c=>c.input.value===c.answer)) { status.textContent='You solved it! A perfect match ♡ 🎉'; grid.classList.add('crossword-complete'); } };
  for(let r=0;r<16;r++) for(let c=0;c<18;c++) { const cell=cells.get(`${r},${c}`); const box=document.createElement('div'); box.className='cross-cell'; if(cell) { const start=starts.indexOf(`${r},${c}`); if(start>=0){const n=document.createElement('span'); n.textContent=start+1; box.append(n);} const input=document.createElement('input'); input.type='text'; input.maxLength=1; input.autocomplete='off'; input.autocapitalize='characters'; input.inputMode='text'; input.spellcheck=false; input.setAttribute('aria-label',`Row ${r+1}, column ${c+1}${start>=0 ? ', clue '+(start+1) : ''}`); input.value=typeof saved[`${r},${c}`]==='string' ? saved[`${r},${c}`].slice(0,1).toUpperCase().replace(/[^A-Z]/g,'') : ''; cell.input=input; box.append(input); input.addEventListener('focus',()=>select(cell)); input.addEventListener('click',()=>select(cell,true)); input.addEventListener('input',()=>{ input.value=input.value.toUpperCase().replace(/[^A-Z]/g,'').slice(-1); input.classList.remove('incorrect'); save(); complete(); if(input.value){const w=words[active], next=cells.get(`${r+w[3]},${c+1-w[3]}`); if(next && next.members.includes(active)) next.input.focus();} }); input.addEventListener('keydown',e=>{ const w=words[active]; if(e.key==='Backspace' && !input.value){const prev=cells.get(`${r-w[3]},${c-(1-w[3])}`); if(prev && prev.members.includes(active)) prev.input.focus();} if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault(); const delta={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key]; const next=cells.get(`${r+delta[0]},${c+delta[1]}`); if(next){const direction=delta[0] ? 1:0; const match=next.members.find(i=>words[i][3]===direction); if(match!==undefined) active=match; next.input.focus();}} }); } else box.classList.add('empty'); grid.append(box); }
  words.forEach((w,i)=>{ const li=document.createElement('li'), b=document.createElement('button'); b.type='button'; b.className='clue-button'; b.dataset.word=i; b.textContent=`${w.number}. ${w[4]} (${w[0].length})`; b.addEventListener('click',()=>{active=i; const cell=cells.get(`${w[1]+15},${w[2]+10}`); cell.input.focus(); select(cell);}); li.append(b); document.getElementById(w[3]?'down-clues':'across-clues').append(li); });
  document.getElementById('crossword-check').addEventListener('click',()=>{let wrong=0, empty=0; cells.forEach(c=>{const bad=c.input.value && c.input.value!==c.answer; c.input.classList.toggle('incorrect',!!bad); if(bad)wrong++; if(!c.input.value)empty++;}); status.textContent=wrong ? `${wrong} letter${wrong===1?' needs':'s need'} another look.` : empty ? 'Looking good so far! Keep going ♡' : 'You solved it! A perfect match ♡ 🎉';});
  document.getElementById('crossword-hint').addEventListener('click',()=>{const w=words[active]; status.textContent=`Hint for ${w.number} ${w[3]?'down':'across'}: ${w[0].length} letters, starting with ${w[0][0]}.`;});
  document.getElementById('crossword-reveal').addEventListener('click',()=>{if(!selected){status.textContent='Choose a square first.'; return;} selected.input.value=selected.answer; selected.input.classList.remove('incorrect'); save(); status.textContent='One little letter, just for you ♡'; complete();});
  document.getElementById('crossword-reset').addEventListener('click',()=>{if(!confirm('Clear your crossword progress?'))return; cells.forEach(c=>{c.input.value='';c.input.classList.remove('incorrect');});save();grid.classList.remove('crossword-complete');status.textContent='A fresh start!';});

  const questions = [
    ['Fight one horse-sized duck','Fight 100 duck-sized horses'],['Have spaghetti for hair','Sweat maple syrup'],['Only whisper forever','Only shout forever'],['Always have wet socks','Always have sand in your bed'],['Be chased by a tiny angry Batman','Be chased by a giant friendly spider'],['Eat pizza with a spoon','Eat ice cream with a fork'],['Sing every sentence','Dance every time you walk'],['Have an entrance theme song','Have a laugh track whenever you speak'],['Have elbows that squeak','Have knees that honk'],['Wear a cape to the grocery store','Wear flippers to a wedding'],['Have a pet cloud that rains indoors','Have a pet sun that never sets'],['Sneezing releases confetti','Hiccups sound like a foghorn'],['Live in a giant shoe','Live in a giant teapot'],['Battle a wizard goose','Negotiate with a pirate squirrel'],['Have pancakes for hands','Have waffles for feet'],['Only travel by pogo stick','Only travel by rolling office chair'],['Be followed by dramatic violin music','Be followed by suspicious kazoo music'],['Wear a crown made of broccoli','Wear a necklace made of pickles'],['Have a refrigerator that judges you','Have a toaster that tells bad jokes'],['Swap voices with a frog','Swap laughs with a seagull'],['Every chair is a beanbag','Every bed is a trampoline'],['Have a disco ball for a head','Have a lava lamp for a nose'],['Speak only in rhymes on Tuesdays','Walk backward on Thursdays'],['Fight a marshmallow dragon','Befriend a grumpy volcano'],['Have permanent clown shoes','Have permanent oven mitts'],['Be the mayor of a town of cats','Be the lifeguard at a duck pond'],['Only eat crunchy soup','Only drink chewy smoothies'],['Have a trampoline floor','Have a slide instead of stairs'],['Get a high five from every stranger','Get a dramatic bow from every pigeon'],['Have eyebrows that change color','Have hair that changes with the weather'],['Always smell like popcorn','Always sound like popcorn popping'],['A robot narrates your life','A pirate subtitles your thoughts'],['Wear a wedding dress to the gym','Wear gym clothes to a royal ball'],['Have a tiny elephant as a roommate','Have a giant hamster as a landlord'],['Have your phone quack when it rings','Have your doorbell moo'],['Only watch movies in reverse','Only listen to songs at half speed'],['Sleep in a hammock of noodles','Bathe in a pool of jelly'],['Have invisible shoes','Have a visible imaginary friend'],['Challenge a penguin to a dance-off','Challenge a sloth to a race'],['Have a personal rain cloud','Have a personal wind machine'],['Receive mail from the moon','Get prank calls from a mermaid'],['Find glitter in every meal','Find googly eyes on every object'],['Have a dramatic slow-motion entrance','Have a cartoon exit through a wall'],['Spend a day as a traffic cone','Spend a day as a garden gnome']
  ];
  const reactions=['A bold choice. The council of ducks approves.','Honestly? Iconic behavior.','Somewhere, a confused superhero applauds.','Chaos has found its champion.','We support this questionable decision.'];
  let order=[],round=0,score=0,timer,answers=[]; const choiceButtons=[...document.querySelectorAll('#chaos-choices button')]; const progress=document.getElementById('chaos-progress'), reaction=document.getElementById('chaos-reaction'), skip=document.getElementById('chaos-skip'), replay=document.getElementById('chaos-replay');
  function render(){ if(round>=order.length){progress.textContent='All choices complete!';document.getElementById('chaos-question').textContent=score>order.length/2?'Your result: Supreme Agent of Chaos 👑':'Your result: Delightfully Unpredictable Legend ✨';document.getElementById('chaos-choices').hidden=true;skip.hidden=true;replay.hidden=false;reaction.textContent='The universe may never recover.'; void submitChaos(); return;} progress.textContent=`Question ${round+1} of ${order.length}`; document.getElementById('chaos-question').textContent='Which chaos are you choosing?'; choiceButtons.forEach((b,i)=>{b.textContent=order[round][i];b.disabled=false;}); reaction.textContent=''; }
  function start(){clearTimeout(timer); order=[...questions]; for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];} round=0;score=0;answers=Array(questions.length).fill(-1);document.getElementById('chaos-compare').textContent='';document.getElementById('chaos-choices').hidden=false;skip.hidden=false;replay.hidden=true;render();}
  choiceButtons.forEach((b,i)=>b.addEventListener('click',()=>{answers[questions.indexOf(order[round])]=i;score+=i;choiceButtons.forEach(x=>x.disabled=true);skip.disabled=true;reaction.textContent=reactions[Math.floor(Math.random()*reactions.length)];timer=setTimeout(()=>{round++;skip.disabled=false;render();},1100);})); skip.addEventListener('click',()=>{round++;render();});replay.addEventListener('click',start);start();

  async function submitChaos() {
    if (!CornerSync.active) return;
    const comparison = document.getElementById('chaos-compare');
    if (!await CornerSync.put('chaos', 'round', { answers })) {
      comparison.textContent = 'Could not save your round.';
      return;
    }
    await compareChaos();
  }
  async function compareChaos() {
    const comparison = document.getElementById('chaos-compare');
    if (!CornerSync.active) { comparison.textContent = ''; return; }
    const generation = CornerSync.generation;
    const result = await CornerSync.rpc('corner_compare_chaos');
    if (generation !== CornerSync.generation) return;
    comparison.textContent = result
      ? 'You picked the same answer ' + result.matches + ' times out of ' + result.compared + ' questions you both answered.'
      : 'Your comparison becomes available after both rounds are complete.';
  }
  window.addEventListener('corner-update', () => {
    if (location.hash === '#chaos' && CornerSync.mine('chaos').length) void compareChaos();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#chaos' && CornerSync.mine('chaos').length) void compareChaos();
  });

  const coupons=[['One Relaxing Massage','Time to trade your worries for a little pampering.'],['You Pick the Movie','The remote is all yours tonight.'],['Breakfast in Bed','A cozy morning, delivered with love.'],['One Free Hug','Redeem for a top-tier squeeze.'],['One Free Kiss','A little kiss, just because.'],['Your Choice of Dinner','You choose the menu; adventure awaits.'],['One Date Planned by Emma','Sit back and let Emma dream up the plan.'],['Ice Cream on Me','Scoops, smiles, and maybe extra sprinkles.'],['One Cozy Movie Night','Blankets, snacks, and the best company.'],['A Day Where You Choose the Plans','You are the captain of today.'],['One Homemade Dinner','Something delicious made with love.'],['One Surprise Date','A mystery adventure is waiting for you.']];
  const couponKey = 'chapter-one.love-coupons.v1';
  const customKey = 'chapter-one.corner.custom-coupons';
  const load = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; }
    catch { return fallback; }
  };
  let redeemed = load(couponKey, {});
  let custom = load(customKey, []);
  const couponGrid = document.getElementById('coupon-grid');
  const label = (tag, text, className = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  };

  function couponAction(text, confirmation, args, success, failure) {
    const control = label('button', text, 'corner-item-action');
    control.type = 'button';
    control.addEventListener('click', async () => {
      if (control.disabled || CornerSync.identity?.id !== args.actor || !confirm(confirmation)) return;
      const generation = CornerSync.generation;
      control.disabled = true;
      const result = await CornerSync.rpc('corner_manage_coupon', args);
      if (generation !== CornerSync.generation) return;
      await CornerSync.refresh();
      if (generation !== CornerSync.generation) return;
      control.disabled = false;
      document.getElementById('status').textContent = result ? success : failure;
    });
    return control;
  }

  function drawCoupons() {
    const signed = CornerSync.active;
    const gifts = signed
      ? CornerSync.items('coupon').map(row => ({ ...row.payload, id: row.id, owner: row.owner }))
      : custom;
    const preset = coupons.map(([title, description], i) => ({ id: String(i), title, description, reusable: false }));
    const redemptions = signed ? CornerSync.items('redemption') : [];
    couponGrid.replaceChildren();
    for (const gift of [...preset, ...gifts]) {
      const { id, title, description, reusable, owner } = gift;
      const entry = redemptions.filter(row => row.payload.coupon === id).sort((a,b) => b.updated_at.localeCompare(a.updated_at))[0];
      const date = signed ? (entry ? new Date(entry.updated_at).toLocaleDateString() : '') : redeemed[id];
      const spent = Boolean(date && !reusable);
      const card = label('article', '', 'coupon' + (spent ? ' redeemed' : ''));
      const state = label('p', date ? (reusable ? 'Last redeemed ' : 'Redeemed ') + date : 'Ready when you are', 'coupon-state');
      const control = label('button', spent ? 'Redeemed' : 'Redeem ♡');
      const fromYou = signed && owner === CornerSync.identity.id;
      control.type = 'button';
      control.disabled = spent || fromYou;
      if (fromYou && !date) state.textContent = 'Given to your partner';
      control.addEventListener('click', async () => {
        if (control.disabled || !confirm('Redeem “' + title + '”?')) return;
        control.disabled = true;
        if (signed) {
          const result = await CornerSync.rpc('corner_redeem_coupon', { coupon_id: id });
          if (result) { await CornerSync.refresh(); return; }
          state.textContent = 'Could not redeem. It may already be used.';
          await CornerSync.refresh();
          if (control.isConnected) control.disabled = false;
          return;
        }
        try {
          const latest = load(couponKey, {});
          if (!reusable && latest[id]) { redeemed = latest; drawCoupons(); return; }
          latest[id] = new Date().toLocaleDateString();
          localStorage.setItem(couponKey, JSON.stringify(latest));
          redeemed = latest;
          drawCoupons();
        } catch { state.textContent = 'Could not save in this browser.'; control.disabled = false; }
      });
      card.append(label('span', reusable ? 'REUSABLE TICKET' : 'GOOD FOR ONE', 'extra-kicker'),
        label('h3', title), label('p', description), state, control);
      if (signed && entry?.owner === CornerSync.identity.id) {
        card.append(couponAction('Undo redemption', 'Undo your redemption of “' + title + '”?',
          { actor: entry.owner, action: 'undo-redemption', coupon_id: id,
            redemption_id: entry.id, redeemed_at: entry.updated_at },
          'Redemption undone.', 'Could not undo this redemption. It may have already changed.'));
      }
      if (fromYou) {
        card.append(couponAction('Delete coupon', 'Delete “' + title + '” for both of you?',
          { actor: owner, action: 'delete-coupon', coupon_id: id },
          'Coupon deleted.', 'Could not delete this coupon. Please try again.'));
      }
      couponGrid.append(card);
    }
  }
  document.getElementById('coupon-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const [title, description, reusable, submit] = form.elements;
    if (!title.value.trim() || !description.value.trim()) return;
    const gift = { id: crypto.randomUUID(), title: title.value.trim(), description: description.value.trim(), reusable: reusable.checked };
    submit.disabled = true;
    try {
      if (CornerSync.active) {
        if (!await CornerSync.put('coupon', gift.id, gift)) return;
      } else {
        const next = [...custom, gift];
        localStorage.setItem(customKey, JSON.stringify(next));
        custom = next;
        drawCoupons();
      }
      form.reset();
    } catch { document.getElementById('status').textContent = 'Could not save the coupon.'; }
    finally { submit.disabled = false; }
  });
  window.addEventListener('corner-update', drawCoupons);
  drawCoupons();
  if (typeof createProgressSync === 'function') {
    const reset = document.getElementById('crossword-reset');
    const reveal = document.getElementById('crossword-reveal');
    const progress = createProgressSync('crossword-progress', [key], document.getElementById('crossword-sync'),
      document.getElementById('crossword-import'), document.getElementById('crossword-retry-sync'), (mode, switched) => {
        crosswordStorage = progress.storage();
        let letters = {};
        try { letters = JSON.parse(crosswordStorage.getItem(key)) || {}; } catch { /* Leave the grid blank. */ }
        reset.disabled = reveal.disabled = !progress.ready;
        if (switched) {
          selected = null;
          status.textContent = '';
        }
        grid.classList.remove('crossword-complete');
        for (const [id, cell] of cells) {
          cell.input.disabled = !progress.ready;
          cell.input.value = typeof letters[id] === 'string' ? letters[id].toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1) : '';
          if (switched) cell.input.classList.remove('incorrect', 'active-word');
        }
        complete();
      });
    for (const cell of cells.values()) cell.input.disabled = true;
    reset.disabled = reveal.disabled = true;
    void progress.init();
  }

})();
