/* D06.2F.5B.3 — draft original B2 document artwork, reusable by game. */
const B2NarrativeDocuments=(()=>{
const documents=[
  {
    "id": "C01",
    "type": "chart",
    "title": "PATIENT CHART / 024",
    "date": "10/15/97",
    "subtitle": "Daniel Mercer, 38 | Auto mechanic",
    "placement": "Medical reception / existing counter paperwork (10.15, 8.0)",
    "paragraphs": [
      "Admission: involuntary transfer.",
      "Repeatedly asks to contact wife.",
      "Patient identifies wedding date and vehicle registration without hesitation.",
      "Progressive ocular and cranial changes observed following return from procedure.",
      "No discharge authorization."
    ]
  },
  {
    "id": "C02",
    "type": "chart",
    "title": "PATIENT CHART / 027",
    "date": "10/16/97",
    "subtitle": "Thomas Keene, 29 | Warehouse worker",
    "placement": "Ward bed 2 / existing chart holder (33.75, 8.33)",
    "paragraphs": [
      "Admission: involuntary transfer.",
      "Severe photophobia. Patient requests lights be extinguished.",
      "Visual examination discontinued due to pain.",
      "Ocular enlargement continues.",
      "Bedside lighting reduced at patient's request."
    ]
  },
  {
    "id": "C03",
    "type": "chart",
    "title": "PATIENT CHART / 029",
    "date": "10/16/97",
    "subtitle": "Victor Hale, 34 | Construction worker",
    "placement": "Ward bed 4 / fallen chart beside overturned bed (41.25, 8.65)",
    "paragraphs": [
      "Admission: volunteer.",
      "Expected physical rehabilitation trial.",
      "Patient reports unfamiliar strength and difficulty controlling movement.",
      "Standard restraints no longer fit upper limbs.",
      "Replacement requested."
    ]
  },
  {
    "id": "C04",
    "type": "chart",
    "title": "PATIENT CHART / 033",
    "date": "10/16/97",
    "subtitle": "Martin Voss, 46 | Bus driver",
    "placement": "Ward bed 6 / existing chart holder (30.0, 19.62)",
    "paragraphs": [
      "Admission: involuntary transfer.",
      "Uneven facial and skeletal development.",
      "Speech remains intelligible despite visible changes.",
      "Patient asks whether his family has been informed.",
      "Request forwarded. No response."
    ]
  },
  {
    "id": "C05",
    "type": "chart",
    "title": "PATIENT CHART / 035",
    "date": "10/13/97",
    "subtitle": "Leonard Pike, 51 | Accountant",
    "placement": "Examination room / writing desk paperwork (18.45, 18.70)",
    "paragraphs": [
      "Admission: involuntary transfer.",
      "Marked recession of facial features.",
      "Patient correctly describes his former workplace and colleagues.",
      "During examination, patient asked for a mirror.",
      "Request declined by attending staff."
    ]
  },
  {
    "id": "C06",
    "type": "chart",
    "title": "PATIENT CHART / 036",
    "date": "10/16/97",
    "subtitle": "Aaron Bell, 25 | College student",
    "placement": "Ward bed 10 / existing chart holder (45.0, 19.62)",
    "paragraphs": [
      "Admission: volunteer.",
      "Abnormal longitudinal growth of limbs.",
      "Changes to both hands impair ability to hold a pencil.",
      "Patient requests to withdraw from study and return to classes.",
      "Withdrawal not authorized."
    ]
  },
  {
    "id": "C07",
    "type": "chart",
    "title": "PATIENT CHART / 031",
    "date": "10/16/97",
    "subtitle": "Michael Sloane, 42 | Telephone repair technician",
    "placement": "Observation room / counter neurological records (42.15, 54.0)",
    "paragraphs": [
      "Admission: involuntary transfer.",
      "Persistent cranial pain. Enlarged cranium and pronounced ocular changes.",
      "Patient identifies a nurse's unspoken concern before examination.",
      "Equipment interference observed.",
      "Further neurological review requested."
    ]
  },
  {
    "id": "C08",
    "type": "chart",
    "title": "PATIENT CHART / 038",
    "date": "10/17/97",
    "subtitle": "Natalie Ellis, 27 | Hotel maintenance worker",
    "placement": "Ward bed 9 / chart holder (41.25, 19.62); proposed survivor bed",
    "paragraphs": [
      "Admission: involuntary transfer.",
      "Initial procedure not performed.",
      "No physiological deviation observed.",
      "Patient anxious but cooperative.",
      "Insists admission is a mistake.",
      "Hold pending authorization."
    ]
  },
  {
    "id": "M01",
    "type": "memo",
    "title": "FAMILY CONTACT REQUESTS",
    "date": "09/30/97",
    "subtitle": "PERSONNEL SERVICES",
    "placement": "Staff office / desk paperwork (11.72, 32)",
    "paragraphs": [
      "Requests from relatives are to be forwarded to the designated liaison.",
      "Do not confirm that a subject has been admitted.",
      "Staff must not provide personal assurances regarding the whereabouts of any subject.",
      "This directive supersedes local discretion."
    ]
  },
  {
    "id": "M02",
    "type": "memo",
    "title": "LIGHTING COMPLAINTS",
    "date": "10/16/97",
    "subtitle": "FACILITIES MANAGEMENT",
    "placement": "Ward / bedside cabinet near bed 2 (34.59, 6.69)",
    "paragraphs": [
      "The repeated replacement of fluorescent lamps in Patient Holding has not resolved the reported faults.",
      "The electrical supply is within specification.",
      "Medical Services has declined our request to isolate the suspected source of interference."
    ]
  },
  {
    "id": "M03",
    "type": "memo",
    "title": "IDENTIFICATION BANDS",
    "date": "10/06/97",
    "subtitle": "MEDICAL SERVICES",
    "placement": "Patient preparation / counter near gown (29.05, 31.48)",
    "paragraphs": [
      "All subjects must retain identification bands during transfer.",
      "Where changes in limb circumference prevent correct fitting, issue a replacement band.",
      "Original subject numbers must be retained. Do not issue new numbers to returning subjects."
    ]
  },
  {
    "id": "M04",
    "type": "memo",
    "title": "BREAK ROOM POLICY",
    "date": "10/10/97",
    "subtitle": "STAFF SERVICES",
    "placement": "Staff refuge / tabletop (20.25, 49.1)",
    "paragraphs": [
      "The break room refrigerator is for employee food only.",
      "Specimen containers must not be stored alongside lunches, regardless of whether they have been marked SAFE.",
      "This is the third reminder."
    ]
  },
  {
    "id": "M05",
    "type": "memo",
    "title": "VISITOR AUTHORIZATION",
    "date": "08/21/97",
    "subtitle": "RESEARCH ACTIVITIES DIVISION",
    "placement": "Staff offices / record forms (15.5, 32.17)",
    "paragraphs": [
      "Visiting research personnel are not subject to routine medical screening or photographic identification.",
      "Do not request signatures on standard entry logs.",
      "Questions concerning exemptions must be directed to Research Administration."
    ]
  },
  {
    "id": "R01",
    "type": "report",
    "title": "SECURITY EQUIPMENT RETURN",
    "date": "10/16/97",
    "subtitle": "SECURITY OPERATIONS",
    "placement": "Checkpoint / counter paperwork (7.85, 66.99)",
    "paragraphs": [
      "Two portable radios returned following disturbance near Patient Holding.",
      "No mechanical fault found in either unit.",
      "Both officers independently reported hearing a voice after the batteries were removed.",
      "Units returned to service."
    ]
  },
  {
    "id": "R02",
    "type": "report",
    "title": "WITHDRAWAL / DISCHARGE REQUEST",
    "date": "09/25/97",
    "subtitle": "MEDICAL INTAKE / SUBJECT 037",
    "placement": "Staff office / desk paperwork (19.82, 32)",
    "paragraphs": [
      "Joseph Reyes, 31, grocery clerk.",
      "Admission recorded as involuntary transfer.",
      "Subject requests discharge and return to employment.",
      "No consent form on file.",
      "Disposition: discharge denied.",
      "Further evaluation pending."
    ]
  },
  {
    "id": "R03",
    "type": "report",
    "title": "COGNITIVE RETENTION TEST",
    "date": "10/09/97",
    "subtitle": "MEDICAL SERVICES / RESEARCH COPY",
    "placement": "Observation room / added clipboard on counter (41.92, 53.86)",
    "paragraphs": [
      "Subjects were asked to recall ordinary details of their lives before admission.",
      "Several recalled family names, childhood addresses and occupations.",
      "Visible physical deviation did not reliably predict loss of memory.",
      "The test does not establish absence of pain or distress."
    ]
  },
  {
    "id": "R04",
    "type": "report",
    "title": "TRANSFER AUTHORIZATION",
    "date": "10/16/97",
    "subtitle": "RESTRICTED DISTRIBUTION",
    "placement": "Scientist chamber / desk record forms (41.85, 62.57)",
    "paragraphs": [
      "SUBJECT: [REDACTED]",
      "DESTINATION: [REDACTED]",
      "Medical clearance: waived.",
      "Receiving authority: [REDACTED]",
      "Further documentation is retained at the receiving sublevel.",
      "Do not duplicate or circulate."
    ]
  },
  {
    "id": "N01",
    "type": "note",
    "title": "UNSENT LETTER",
    "date": "10/12/97",
    "subtitle": "PERSONAL / UNSIGNED",
    "placement": "Staff office / desk by existing family photo (8.62, 32)",
    "paragraphs": [
      "I told you this assignment was going to be boring. I wish it was.",
      "I keep trying to imagine what I would say if you asked me what we do down here.",
      "I don't think I could look you in the eye.",
      "I'll call when I get home."
    ]
  },
  {
    "id": "N02",
    "type": "note",
    "title": "SHIFT REMINDER",
    "date": "10/17/97",
    "subtitle": "PERSONAL / UNSIGNED",
    "placement": "Locker room / existing bench (8.3, 46.7)",
    "paragraphs": [
      "Ask someone to cover tomorrow.",
      "Pick up groceries.",
      "Call Mom.",
      "Find out why the people in Holding keep asking me questions I haven't said out loud."
    ]
  },
  {
    "id": "N03",
    "type": "note",
    "title": "NOTE TO SELF",
    "date": "10/17/97",
    "subtitle": "PERSONAL / UNSIGNED",
    "placement": "Staff office / desk paperwork (8.62, 40.4)",
    "paragraphs": [
      "I heard Subject 031 crying during evaluation yesterday.",
      "He asked me to make it stop.",
      "When I left the room I could still hear him.",
      "I don't know how much longer I can do this."
    ]
  }
];
function wrap(ctx,text,width){const out=[];let line='';for(const w of text.split(/\s+/)){const s=line?line+' '+w:w;if(line&&ctx.measureText(s).width>width){out.push(line);line=w;}else line=s;}if(line)out.push(line);return out;}
function artwork(id){const d=documents.find(d=>d.id===id);if(!d)throw Error('Unknown document '+id);const c=document.createElement('canvas');c.width=432;c.height=558;const g=c.getContext('2d');g.fillStyle=d.type==='note'?'#ded7bc':d.type==='chart'?'#e4e0cb':'#e8dfc7';g.fillRect(0,0,432,558);g.fillStyle='#454137';let y=30;const bold=(t,sz,x,y)=>{g.font='bold '+sz+'px monospace';g.fillText(t,x,y)};bold(d.type==='note'?'PERSONAL NOTE':'U.S. DEPARTMENT OF DEFENSE',14,22,y);bold(d.type==='chart'?'B2 / MEDICAL SERVICES':d.type==='note'?'PRIVATE CORRESPONDENCE':'B2 / INTERNAL RECORD',15,22,53);g.fillRect(22,65,388,2);g.font='bold 17px monospace';y=91;for(const line of wrap(g,d.title,388)){g.fillText(line,22,y);y+=21;}g.fillStyle='#7c3b32';bold(d.date+'  /  '+(d.type==='note'?'PERSONAL':'INTERNAL USE'),13,22,y+3);y+=27;g.fillStyle='#34332e';g.font='bold 14px monospace';for(const line of wrap(g,d.subtitle,388)){g.fillText(line,22,y);y+=18;}y+=12;g.font='16px monospace';let lines=d.paragraphs.map(p=>wrap(g,p,388));let total=lines.reduce((n,l)=>n+l.length,0),space=5,step=Math.min(21,Math.floor((502-y-space*(lines.length-1))/Math.max(1,total-1)));if(step<15)throw Error('Page overflow '+id);for(const block of lines){for(const line of block){g.fillText(line,22,y);y+=step;}y+=space;}g.fillStyle='#777062';g.fillRect(22,514,388,1);g.font='12px monospace';g.fillText(d.type==='note'?'':'RAD / 1997                         FILE COPY',22,537);return c;}
return {documents,artwork};})();
