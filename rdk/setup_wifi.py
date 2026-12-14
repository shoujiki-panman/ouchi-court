"""Configure only a connected CourtWifi sketch using macOS serial devices."""
import getpass, glob, os, select, sys, termios, time, tty

def wait_for(fd,marker):
    until=time.monotonic()+5
    buf=b''
    while time.monotonic()<until:
        if select.select([fd],[],[],.3)[0]:
            chunk=os.read(fd,512)
            if not chunk:break
            buf=(buf+chunk)[-2048:]
            if marker in buf.splitlines():return True
    return False

ports=glob.glob('/dev/cu.usbmodem*')+glob.glob('/dev/cu.usbserial*')
if len(ports)!=1:
    sys.exit('USB機器を1台だけ接続してください。検出 '+str(ports))
fd=os.open(ports[0],os.O_RDWR|os.O_NOCTTY|os.O_NONBLOCK)
try:
    tty.setraw(fd)
    cfg=termios.tcgetattr(fd)
    cfg[4:6]=[termios.B115200]*2
    termios.tcsetattr(fd,termios.TCSANOW,cfg)
    termios.tcflush(fd,termios.TCIFLUSH)
    if not wait_for(fd,b'COURTWIFI-K151-1'):
        sys.exit('CourtWifiの応答がありません。設定は送信していません。')
    ssid=input('2.4GHz Wi-Fi 名 > ').encode()
    password=getpass.getpass('Wi-Fi パスワード（Mac内で入力） > ').encode()
    if not 1<=len(ssid)<=32 or not 8<=len(password)<=63 or b'\t' in ssid+password:
        sys.exit('Wi-Fi 名またはパスワードの長さを確認してください')
    packet=b'SET\t'+ssid+b'\t'+password+b'\n'
    if os.write(fd,packet)!=len(packet) or not wait_for(fd,b'COURTWIFI-SAVED'):
        sys.exit('保存応答がありません。本体画面を確認してください。')
    print('再起動後、画面のIPとコードを使用してください。')
finally:
    os.close(fd)
