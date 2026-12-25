import { supabase } from '../lib/supabase.js';
import { PLATFORM } from '../config/platform.js';
import { isBusinessListing } from '../lib/listingDisplay.js';

function panel(parent) {
  const box = document.createElement('section');
  box.style.cssText = 'background:var(--ah-soft,#f1f6fa);color:var(--ah-ink,#18344c);padding:16px;border-radius:12px;margin:12px 0;line-height:1.6;overflow-wrap:anywhere';
  parent.append(box);
  return box;
}

function action(parent, label, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.style.cssText = 'background:#155486;color:white;border:0;border-radius:8px;padding:8px 12px;margin:5px;cursor:pointer';
  parent.append(button);
  button.onclick = async () => {
    button.disabled = true;
    try {
      await run();
    } catch {
      alert('Sprememba ni uspela. Preverite pravice, podatke in trenutno stanje.');
    } finally { button.disabled = false; }
  };
}

async function save(name,params) {
  const {error} = await supabase.rpc(name,params);
  if (error) throw error;
}

/** The company behind a listing, when an administrator has confirmed it. */
async function confirmedBusiness(listing) {
  if (!isBusinessListing(listing) || !listing.ownerId) return null;
  const {data} = await supabase.from('businesses').select('id,name')
    .eq('owner_id',listing.ownerId).eq('platform',PLATFORM.id).eq('tier','verified').maybeSingle();
  return data;
}

export async function showTrust(listing) {
  const anchor = document.querySelector('.lp-seller-pill-info')?.parentElement?.parentElement || document.querySelector('#lpReportBtn');
  if (!anchor || !listing?.id) return;
  const [{data,error},business] = await Promise.all([supabase.rpc('seller_summary',{listing:listing.id}),confirmedBusiness(listing)]);
  if (error || !data || !Number.isInteger(data.count) || !anchor.isConnected) return;
  const box = panel(document.createDocumentFragment());
  anchor.after(box);
  box.onclick = e => { if (!e.target.closest('a')) e.stopPropagation(); };
  const heading = document.createElement('strong');
  heading.textContent = business ? '✓ Potrjeno podjetje' : data.identity ? '✓ Identiteto je preveril skrbnik' : 'Identiteta ni preverjena';
  box.append(heading);
  if (business) {
    const profile = document.createElement('a');
    profile.href = '/poslovni-profil?id='+encodeURIComponent(business.id);
    profile.textContent = business.name;
    profile.style.cssText = 'color:inherit;text-decoration:underline';
    box.append(' · ',profile);
  }
  box.append(document.createElement('br'));
  if (data.email) box.append('Potrjen e-poštni naslov · ');
  box.append(data.count ? 'Ocena stika '+data.average+' / 5 ('+data.count+')' : 'Še brez ocen');
  const help = document.createElement('small');
  help.style.display = 'block';
  help.textContent = 'Ocene so od uporabnikov, ki so poslali povpraševanje. Nakup ni potrjen. Oznake ne jamčijo za ponudbo.';
  box.append(help);
  if (data.eligible) {
    const field = document.createElement('select');
    field.setAttribute('aria-label','Ocena stika');
    for (let i=1;i<=5;i++) field.add(new Option(i+' / 5',String(i)));
    field.selectedIndex = -1;
    box.append(field);
    action(box,'Oceni stik',async () => {
      if (!field.value || !confirm('Oddam enkratno oceno '+field.value+' / 5?')) return;
      await save('rate_seller',{listing:listing.id,score:Number(field.value)});
      box.remove();
      await showTrust(listing);
    });
  }
}

export async function scoreCases(parent,staff=false) {
  const {data,error} = await supabase.rpc('score_cases',{staff});
  if (error || !Array.isArray(data) || !parent?.isConnected) return;
  const box = panel(parent);
  const title = document.createElement('strong');
  title.textContent = staff ? 'Ugovori in preverjanje identitete' : 'Prejete ocene in ugovori';
  box.append(title);
  if (staff) {
    const input = document.createElement('input');
    input.placeholder = 'ID prodajalca';
    input.setAttribute('aria-label',input.placeholder);
    box.append(document.createElement('br'),input);
    for (const verified of [true,false]) {
      action(box,verified?'Potrdi identiteto':'Prekliči oznako',async () => {
        const account = input.value.trim();
        if (!account || !confirm((verified?'Identiteto sem osebno preveril. Potrdim ':'Prekličem oznako za ')+account+'?')) return;
        const reason = prompt('Podlaga odločitve brez osebnih podatkov (10–200 znakov)');
        if (!reason) return;
        await save('verify_seller',{account,verified,reason});
        input.value = '';
        alert('Odločitev je zabeležena.');
      });
    }
  }
  if (!data.length) box.append(document.createElement('br'),'Ni zapisov.');
  for (const row of data) {
    const line = document.createElement('p');
    box.append(line);
    line.textContent = new Date(row.created).toLocaleDateString('sl')+' · '+row.stars+' / 5';
    if (row.appeal) line.append(' · '+row.appeal);
    if (row.decision) line.append(row.removed?' · Odstranjena · ':' · Ohranjena · ',row.decision);
    else if (!staff && row.appeal) line.append(' · V obravnavi');
    else for (const remove of staff?[true,false]:[null]) {
      action(line,staff?(remove?'Odstrani oceno':'Ohrani oceno'):'Ugovor',async () => {
        const reason = prompt('Obrazložitev brez osebnih podatkov (10–500 znakov)');
        if (!reason) return;
        await save('score_action',{case_id:row.case_id,reason,remove_score:remove});
        box.remove();
        await scoreCases(parent,staff);
      });
    }
  }
}
