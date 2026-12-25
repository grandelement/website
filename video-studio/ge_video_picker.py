#!/usr/bin/env python3
"""Simple local GUI: choose the Back Room job, source and output folder."""
import subprocess
import sys
from pathlib import Path
import tkinter as tk
from tkinter import filedialog, messagebox, ttk

root=tk.Tk()
root.title("GE Video Studio")
root.geometry("720x400")
here=Path(__file__).resolve().parent
vars={k:tk.StringVar() for k in ("job","music","output","bg","logo")}
vars["music"].set(str(here.parent))
def pick(k,folder=False):
    result=filedialog.askdirectory() if folder else filedialog.askopenfilename(filetypes=[("Render job","*.json")] if k=="job" else [("Images","*.jpg *.jpeg *.png *.webp *.svg"),("All files","*")])
    if result:vars[k].set(result)
for row,(k,label,folder) in enumerate([("job","Back Room job",False),("music","Local GE music root",True),("output","Output / Google Drive folder",True),("bg","Custom background (optional)",False),("logo","Custom center logo (optional)",False)]):
    ttk.Label(root,text=label).grid(row=row,column=0,sticky="w",padx=10,pady=8)
    ttk.Entry(root,textvariable=vars[k]).grid(row=row,column=1,sticky="ew",padx=4)
    ttk.Button(root,text="Choose…",command=lambda k=k,folder=folder:pick(k,folder)).grid(row=row,column=2,padx=10)
root.columnconfigure(1,weight=1)
square=tk.BooleanVar(value=False)
ttk.Checkbutton(root,text="Keep logo's original shape",variable=square).grid(row=5,column=1,sticky="w")
status=tk.StringVar(value="Choose a job exported from Back Room.")
ttk.Label(root,textvariable=status,wraplength=650).grid(row=7,column=0,columnspan=3,pady=10)
def run():
    if not all(vars[k].get() for k in ("job","music","output")):
        messagebox.showerror("GE Video Studio","Choose the job, music root and output folder.");return
    cmd=[sys.executable,str(here/"ge_render_screensaver.py"),"--job",vars["job"].get(),"--music-root",vars["music"].get(),"--output-dir",vars["output"].get()]
    for key,arg in [("bg","--background"),("logo","--logo")]:
        if vars[key].get():cmd.extend([arg,vars[key].get()])
    if square.get():cmd.append("--square-logo")
    status.set("Rendering locally. Progress appears in the terminal. Leave this computer on.")
    button.configure(state="disabled")
    def check():
        result=proc.poll()
        if result is None:root.after(1000,check);return
        button.configure(state="normal")
        status.set("Render finished. Review the MP4 before publishing." if result==0 else "Render did not complete. See the terminal for the error.")
    try:proc=subprocess.Popen(cmd);root.after(1000,check)
    except OSError as e:button.configure(state="normal");status.set(str(e))
button=ttk.Button(root,text="CREATE VIDEOS",command=run);button.grid(row=6,column=1,pady=16)
root.mainloop()
