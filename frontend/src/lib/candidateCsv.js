// Structural preview validation only. The server still validates candidate values and duplicates.
export function parseCandidateCsv(input){
  const text=String(input??'').replace(/^\uFEFF/,'');
  const rows=[];
  let row=[],cell='',quoted=false,closed=false;
  const finishCell=()=>{row.push(cell.trim());cell='';closed=false;};
  const finishRow=()=>{finishCell();if(row.some(Boolean))rows.push(row);row=[];};
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){
      if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}
      else if(ch==='"'){quoted=false;closed=true;}
      else cell+=ch;
    }else if(ch===','){finishCell();}
    else if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;finishRow();}
    else if(ch==='"'){
      if(closed||cell.trim())throw Error('Unexpected quotation mark in CSV row '+(rows.length+1)+'.');
      cell='';quoted=true;
    }else if(closed){
      if(!/\s/.test(ch))throw Error('Unexpected text after a quoted field in CSV row '+(rows.length+1)+'.');
    }else cell+=ch;
  }
  if(quoted)throw Error('CSV contains an unclosed quoted field.');
  finishRow();
  if(rows.length<2)throw Error('CSV must include a header row and at least one candidate row.');
  if(rows.length>501)throw Error('Maximum 500 rows per upload.');
  const headers=rows[0].map(value=>value.toLowerCase());
  if(headers.some(value=>!value))throw Error('CSV has an empty column header.');
  if(new Set(headers).size!==headers.length)throw Error('CSV contains duplicate column headers.');
  const required=['full_name','email','role','department'];
  const missing=required.filter(key=>!headers.includes(key));
  if(missing.length)throw Error('CSV is missing required columns: '+missing.join(', ')+'.');
  const known=new Set(['candidate_id','full_name','email','role','department','source','stage','applied_date','recruiter','notes']);
  const ignored=headers.filter(key=>!known.has(key));
  const records=rows.slice(1).map((values,i)=>{
    if(values.length!==headers.length)throw Error('CSV data row '+(i+1)+' has '+values.length+' columns; expected '+headers.length+'.');
    const record=Object.fromEntries(headers.map((key,index)=>[key,values[index]]));
    return record;
  });
  return {records,ignored};
}
