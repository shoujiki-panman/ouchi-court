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
        threading.Thread(target=watch,daemon=True).start()
        sys.argv=['court_eyes.py','--origin','http://127.0.0.1:8899']
        court_eyes.main()
    finally:

        for sig in (signal.SIGINT,signal.SIGTERM,signal.SIGKILL):
            if not graph:break
            try:os.killpg(graph.pid,sig)
            except ProcessLookupError:break
            try:graph.wait(4)
            except sp.TimeoutExpired:continue
            break
if __name__=='__main__':run()
