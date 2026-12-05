// 自定义 replacer 函数，在序列化时将 Set 对象转换为数组
export function setReplacer(_key, value) {
    if (value instanceof Set) {
        return {
            _type: 'Set',
            _value: [...value]
        };
    }
    return value;
}

