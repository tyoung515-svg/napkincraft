"""Assemble desktop distributions from a packed npm app and pinned upstream archives."""
import argparse, gzip, hashlib, io, json, os, plistlib, shutil, subprocess, tarfile, tempfile, zipfile
from pathlib import Path
import urllib.request

ROOT=Path(__file__).resolve().parents[1]
PKG=ROOT/'packaging'
VERSION=json.loads((ROOT/'package.json').read_text())['version']
DIGESTS=json.loads((PKG/'checksums.json').read_text())
OUT=ROOT/'release'
CACHE=Path(os.getenv('NAPKIN_CACHE',ROOT/'.cache')).resolve()
TARGETS=['linux-x64','win-x64','win-arm64','darwin-arm64','darwin-x64']

def run(*args,**options):
    subprocess.run([str(a) for a in args],check=True,**options)

def fetch(name):
    path=CACHE/name
    if not path.exists():
        url=('https://nodejs.org/dist/v24.24.0/' if name.startswith('node-') else
             'https://github.com/tangency-labs/solidcraft/releases/download/v0.66.0/')
        print('Fetching',name,flush=True)
        tmp=path.with_suffix('.part')
        urllib.request.urlretrieve(url+name,tmp)
        tmp.replace(path)
    with path.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=DIGESTS[name]:
            raise ValueError('Archive checksum mismatch for '+name)
    return path

def executable(path,cmd):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text('#!/bin/sh\nset -eu\n'+cmd+'\n')
    path.chmod(0o755)

def stage(dest,target):
    system,arch=target.split('-')
    cad_os={'darwin':'macos','win':'windows','linux':'linux'}[system]
    cad_arch=arch if system=='win' else {'x64':'x86_64','arm64':'aarch64'}[arch]
    ext='.zip' if system=='win' else '.tar.xz'
    node=fetch('node-v24.24.0-'+target+ext)
    cad=fetch('solidcraft-cli-0.66.0-'+cad_os+'-'+cad_arch+('.tar.gz' if system=='linux' else '.zip'))
    runtime=dest/'runtime'
    runtime.mkdir(parents=True)
    with tarfile.open(OUT/f'napkincraft-{VERSION}.tgz') as archive:
        archive.extractall(dest, filter='data')
    (dest/'package').rename(dest/'app')
    with (zipfile.ZipFile(node) if system=='win' else tarfile.open(node)) as archive:
        for filename in (['node.exe','LICENSE'] if system=='win' else ['bin/node','LICENSE']):
            member=node.name[:-len(ext)]+'/'+filename
            src=archive.open(member) if system=='win' else archive.extractfile(member)
            with src, (runtime/Path(filename).name).open('wb') as out:
                shutil.copyfileobj(src,out)
    if cad.suffix=='.zip':
        with zipfile.ZipFile(cad) as archive:
            archive.extractall(dest)
    else:
        with tarfile.open(cad) as archive:
            archive.extractall(dest,filter='data')
    next(dest.glob('solidcraft-cli-*')).rename(dest/'cad')
    if system!='win':
        (runtime/'node').chmod(0o755)
        (dest/'cad/solidcraft-cli').chmod(0o755)

def icon(path):
    from PIL import Image
    png=path.with_suffix('.png')
    run('rsvg-convert','-w',1024,'-h',1024,'-o',png,ROOT/'public/mark.svg')
    Image.open(png).save(path)

def windows(tmp,target):
    arch=target.split('-')[1]
    dest=tmp/'stage'
    stage(dest,target)
    exe=OUT/f'Napkincraft-{VERSION}-Windows-{arch}-Setup.exe'
    ico=tmp/'icon.ico'
    icon(ico)
    for source in ['launcher.nsi','installer.nsi']:
        run(os.environ.get('MAKENSIS','makensis'),'-V2',f'-DSTAGE={dest}',f'-DICON={ico}',
            f'-DARCH={arch}',f'-DVERSION={VERSION}',f'-DDEST={exe}',PKG/source)

def mac(tmp,target):
    contents=tmp/'Napkincraft.app/Contents'
    stage(contents/'Resources',target)
    icon(contents/'Resources/Napkincraft.icns')
    executable(contents/'MacOS/Napkincraft','''cd "$(dirname "$0")/../Resources"
exec ./runtime/node ./app/bin/napkincraft.js --desktop "$@"''')
    executable(contents/'MacOS/napkincraft-mcp','''cd "$(dirname "$0")/../Resources"
exec ./runtime/node ./app/stdio.js''')
    (contents/'Info.plist').write_bytes(plistlib.dumps(dict(CFBundleExecutable='Napkincraft',
      CFBundleName='Napkincraft',CFBundleIdentifier='app.napkincraft.desktop',CFBundlePackageType='APPL',
      CFBundleShortVersionString=VERSION,CFBundleVersion=VERSION,CFBundleIconFile='Napkincraft.icns',
      LSUIElement=True,NSHighResolutionCapable=True)))
    arch='Apple-Silicon' if 'arm64' in target else 'Intel'
    with zipfile.ZipFile(OUT/f'Napkincraft-{VERSION}-macOS-{arch}.zip','w',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
        for f in sorted(contents.rglob('*')):
            if f.is_file() and f.name!='Napkincraft.png':
                z.write(f,f.relative_to(tmp))

def portable_pacman_package(src):
    # Local makepkg records a complete list of the workstation's installed packages.
    # Leave that optional host inventory out of the shared preview and its mtree.
    dest=OUT/src.name
    with subprocess.Popen(['zstd','-dc',src],stdout=subprocess.PIPE) as unzip, \
         subprocess.Popen(['zstd','-T2','-f','-q','-o',dest],stdin=subprocess.PIPE) as compress:
        with tarfile.open(fileobj=unzip.stdout,mode='r|') as old, \
             tarfile.open(fileobj=compress.stdin,mode='w|') as new:
            for f in old:
                if f.name=='.BUILDINFO':
                    continue
                data=old.extractfile(f) if f.isfile() else None
                if f.name=='.MTREE':
                    lines=gzip.decompress(data.read()).splitlines(keepends=True)
                    raw=gzip.compress(b''.join(l for l in lines if not l.startswith(b'./.BUILDINFO ')),mtime=0)
                    f.size=len(raw)
                    data=io.BytesIO(raw)
                new.addfile(f,data)
        unzip.stdout.read()
        compress.stdin.close()
        if unzip.wait() or compress.wait():
            raise RuntimeError('Arch package compression failed')

def linux(tmp,target,arch_pkg):
    dest=tmp/'napkincraft'
    stage(dest,target)
    for cmd,entry in [('napkincraft','bin/napkincraft.js'),('napkincraft-mcp','stdio.js')]:
        executable(dest/cmd,'base=$(dirname "$(readlink -f "$0")")\nexec "$base/runtime/node" "$base/app/'+entry+'" "$@"')
    run('tar','--numeric-owner','--owner=0','--group=0','-C',tmp,'-czf',OUT/f'Napkincraft-{VERSION}-Linux-x64.tar.gz','napkincraft')
    if arch_pkg:
        shutil.copy(PKG/'PKGBUILD',tmp)
        shutil.copy(PKG/'napkincraft.desktop',tmp)
        shutil.copy(ROOT/'public/mark.svg',tmp)
        run('makepkg','--nodeps','--noconfirm',cwd=tmp,
            env={**os.environ,'PACKAGER':'Napkincraft contributors','PKGDEST':str(tmp),'PKGEXT':'.pkg.tar.zst'})

        portable_pacman_package(next(tmp.glob('napkincraft-*.pkg.tar.zst')))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('targets',nargs='*')
    parser.add_argument('--arch-package',action='store_true')
    args=parser.parse_args()
    OUT.mkdir(exist_ok=True)
    CACHE.mkdir(exist_ok=True,parents=True)
    for target in args.targets or TARGETS:
        if target not in TARGETS: parser.error('Unknown target '+target)
        print('Building',target,flush=True)
        with tempfile.TemporaryDirectory(prefix='napkincraft-') as folder:
            tmp=Path(folder)
            if target.startswith('win'): windows(tmp,target)
            elif target.startswith('darwin'): mac(tmp,target)
            else: linux(tmp,target,args.arch_package)
if __name__=='__main__':
    main()
