"""Attach face landmarks to an existing TROS body and camera graph."""
import os, signal, subprocess as sp, sys, threading, time
import court_eyes

def run():
    topic='/hobot_face_landmarks_detection'
    status=sp.run(['ros2','topic','info',topic],capture_output=True,text=True,timeout=12)
    graph=None
    if not any(line.startswith("Publisher count: ") and int(line.split()[-1])>0 for line in status.stdout.splitlines()):
        graph=sp.Popen(['ros2','launch','face_landmarks_detection','face_landmarks_det_node.launch.py',
            'ai_msg_sub_topic_name:=/hobot_mono2d_body_detection','ai_msg_pub_topic_name:='+topic,
            'is_shared_mem_sub:=1','sharedmem_img_topic_name:=/hbmem_img','dump_render_img:=0','log_level:=warn'],
            stdin=sp.DEVNULL,start_new_session=True)
    def watch():
        import select
        while select.select([sys.stdin],[],[],18)[0] and sys.stdin.readline(): pass
        os.kill(os.getpid(),signal.SIGINT)
    def stop(*a):raise KeyboardInterrupt
    for sig in [signal.SIGHUP,signal.SIGTERM]:signal.signal(sig,stop)
    try:
        time.sleep(3)
        if graph and graph.poll() is not None:
            print('顔検出を開始できませんでした。挙手のみで続けます。')
            graph=None

        sys.argv=['court_eyes.py','--origin','http://127.0.0.1:8899','--width',os.environ.get('COURT_WIDTH') or '960']
        port=os.environ.get("COURT_GAZE","off")
        wifi=None
        if port=="wifi":
            from wifi_gaze import WifiGaze
            wifi=WifiGaze(*sys.stdin.readline().strip().split())
            port="off"
        threading.Thread(target=watch,daemon=True).start()
        if port=="pair":
            import glob
            def ports():
                return set(glob.glob("/dev/ttyACM[0-9]*")+glob.glob("/dev/ttyUSB[0-9]*"))
            before=ports()
            print("今、CourtGaze のみを RDK の USB に接続してください（45秒以内）",flush=True)
            port="off"
            for _ in range(90):
                time.sleep(.5)
                if ports()-before:
                    time.sleep(1)
                    added=ports()-before
                    if len(added)==1:
                        port=added.pop()
                    break
            if port=="off":
                print("USB ポートを特定できません。画面のみで続けます。",flush=True)
        if port!="off":
            sys.argv.extend(["--usb",port])
        try:
            court_eyes.main(wifi)
        finally:
            if wifi: wifi.close()
    finally:

        for sig in (signal.SIGINT,signal.SIGTERM,signal.SIGKILL):
            if not graph:break
            try:os.killpg(graph.pid,sig)
            except ProcessLookupError:break
            try:graph.wait(4)
            except sp.TimeoutExpired:continue
            break
if __name__=='__main__':run()
