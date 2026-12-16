/* Keep native source scrolling, but allocate syntax spans only near the
   viewport or a highlighted site. The trace always retains the full source. */
(function(root){
    "use strict";
    const pageSize=80;
    function build(zone,lines,tokens,makeRow){
        const body=document.createElement("div"), rows=new Array(lines.length);
        const pages=[], loaded=new Set(), pins=new Set();
        const paged=lines.length>640 && !!globalThis.IntersectionObserver;
        let scroll=0,horizontal=0,skip;
        function hydrate(page){
            if(!page || loaded.has(page)){return;}
            loaded.add(page);
            const fragment=document.createDocumentFragment();
            for(let i=page.first;i<page.end;i++){
                const row=makeRow(i,lines[i],tokens[i+1]||[]);
                if(skip && i+1>=skip[0] && i+1<=skip[1] && i+1!==skip[2]){
                    row.classList.add("skipped");row.children[1].textContent="–";
                }
                fragment.append(row);rows[i]=row;
            }
            page.node.style.height="";page.node.append(fragment);
        }
        function trim(){
            for(const page of loaded){
                if(loaded.size<=8){return;}
                if(page.near || pins.has(page) || !body.isConnected || page.node.contains(document.activeElement)){continue;}
                const height=page.node.getBoundingClientRect().height;
                if(!height){continue;}
                page.node.style.height=height+"px";page.node.replaceChildren();loaded.delete(page);
                for(let i=page.first;i<page.end;i++){delete rows[i];}
            }
        }
        const observer=paged?new IntersectionObserver(entries=>{
            if(!body.isConnected){return;}
            for(const item of entries){
                const page=pages[Number(item.target.dataset.page)];
                page.near=item.isIntersecting;
                if(page.near){hydrate(page);}
            }
            trim();
        },{root:zone,rootMargin:"600px 0px"}):null;
        if(paged){
            for(let i=0;i<lines.length;i+=pageSize){
                const node=document.createElement("div"), end=Math.min(lines.length,i+pageSize);
                node.className="sourcePage";node.dataset.page=pages.length;
                node.style.height=(end-i)+"lh";
                body.append(node);pages.push({node,first:i,end});
            }
        }else{hydrate({node:body,first:0,end:lines.length});}
        function pin(line){
            if(!paged || !line){return;}
            const page=pages[Math.floor((line-1)/pageSize)];
            if(page){pins.add(page);hydrate(page);}
        }
        return {rows,
            attach(){
                zone.replaceChildren(body);
                zone.scrollTop=scroll;zone.scrollLeft=horizontal;
                if(observer){for(const p of pages){observer.observe(p.node);}}
            },
            detach(){
                scroll=zone.scrollTop;horizontal=zone.scrollLeft;
                observer?.disconnect();skip=undefined;
                body.remove();
            },
            prepare(lines,range,active){
                if(skip){
                    for(const row of body.querySelectorAll(".skipped")){row.classList.remove("skipped");row.children[1].textContent="";}
                }
                skip=range?.length?[...range,active]:undefined;
                pins.clear();for(const n of lines){pin(n);}
                if(skip){
                    for(const page of loaded){
                        for(let i=Math.max(skip[0]-1,page.first);i<Math.min(skip[1],page.end);i++){
                            if(i+1!==active){rows[i].classList.add("skipped");rows[i].children[1].textContent="–";}
                        }
                    }
                }
                if(paged){trim();}
            }
        };
    }
    function create(zone,makeRow){
        const cache=new Map();
        let current;
        return {
            open(trace,file){
                if(current){current.prepare([]);current.detach();current=undefined;}
                const src=trace.sources.get(file);
                if(!src){cache.clear();zone.replaceChildren();return [];}
                current=cache.get(file)||build(zone,trace.sourceLines(file),src.tokens,makeRow);
                cache.delete(file);cache.set(file,current);
                if(cache.size>3){cache.delete(cache.keys().next().value);}
                current.attach();return current.rows;
            },
            prepare(...args){current?.prepare(...args);}
        };
    }
    root.PLVSource={create};
})(globalThis);
