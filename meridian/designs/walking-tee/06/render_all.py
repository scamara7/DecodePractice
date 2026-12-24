import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); import runner as r
for i in range(1,13): r.frame(i,int(sys.argv[1])); print(i,flush=True)
