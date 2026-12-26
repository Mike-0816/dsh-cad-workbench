# dsh-cad-workbench: open an STL in SolidWorks (Windows + pywin32) and capture a screenshot.
# Usage: python solidworks_open.py <stl> <bmp out> <sldprt out or "-">
import sys, os
import pythoncom
import win32com.client as w

def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    stl, bmp, sld = sys.argv[1], sys.argv[2], sys.argv[3]
    pythoncom.CoInitialize()
    app = w.Dispatch("SldWorks.Application")
    try:
        app.Visible = True
    except Exception:
        pass
    VNULL = w.VARIANT(pythoncom.VT_DISPATCH, None)
    err = w.VARIANT(pythoncom.VT_BYREF | pythoncom.VT_I4, 0)
    doc = app.LoadFile4(stl, "r", VNULL, err)
    if doc is None:
        doc = app.ActiveDoc
    if doc is None:
        print("ERROR=LoadFile4 returned None, err=%d" % err.value)
        return 1
    try:
        doc.ViewDisplayShaded()
    except Exception as e:
        print("NOTE=ViewDisplayShaded: %s" % e)
    try:
        doc.ShowNamedView2("*Isometric", 7)
        doc.ViewZoomtofit2()
    except Exception as e:
        print("NOTE=view: %s" % e)
    title = doc.GetTitle  # dynamic dispatch exposes this as a property (not callable)
    ok = False
    try:
        ok = bool(doc.SaveBMP(bmp, 1600, 1200))
    except Exception as e:
        print("ERROR=SaveBMP: %s" % e)
    saved = False
    if sld and sld != "-":
        e2 = w.VARIANT(pythoncom.VT_BYREF | pythoncom.VT_I4, 0)
        w2 = w.VARIANT(pythoncom.VT_BYREF | pythoncom.VT_I4, 0)
        try:
            saved = bool(doc.Extension.SaveAs(sld, 0, 1, VNULL, e2, w2))
        except Exception as e:
            print("NOTE=SaveAs: %s" % e)
    print("TITLE=" + str(title))
    print("BMP_OK=" + ("True" if ok else "False"))
    print("BMP=" + bmp)
    print("SLD_SAVED=" + ("True" if saved else "False"))
    print("SLD=" + (sld if saved else ""))
    return 0

if __name__ == "__main__":
    sys.exit(main() or 0)
